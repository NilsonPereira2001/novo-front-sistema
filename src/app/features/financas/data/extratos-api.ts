/**
 * Extratos bancários (ExtratoController, PR #8 do back-novo).
 *   GET    financas/extratos?conta=&status=&de=&ate=&texto=&lote=&pagina=&tamanho=   (FINANCAS_VER)
 *   POST   financas/extratos/importar  multipart: arquivo (.ofx/.csv/.txt, até 5 MB) + idConta   (FINANCAS_LANCAR)
 *   DELETE financas/extratos/lotes/{lote}
 *   POST   financas/extratos/{id}/conciliar {idMovimento} | lancar {idCategoria, descricao, idFornecedor, idDepartamento}
 *          | ignorar {motivo} | desfazer
 *
 * As linhas do extrato não mexem no saldo; servem para conferir. Conciliar liga a linha a um lançamento
 * (baixando-o, se estava em aberto) ou cria um lançamento já pago a partir dela.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';
import { SituacaoMovimento } from './financas-api';

export const EXTRATOS_API = {
  lista: '/financas/extratos',
  importar: '/financas/extratos/importar',
  lote: (lote: string) => `/financas/extratos/lotes/${encodeURIComponent(lote)}`,
  conciliar: (id: number) => `/financas/extratos/${id}/conciliar`,
  lancar: (id: number) => `/financas/extratos/${id}/lancar`,
  ignorar: (id: number) => `/financas/extratos/${id}/ignorar`,
  desfazer: (id: number) => `/financas/extratos/${id}/desfazer`,
} as const;

export const EXTENSOES_EXTRATO = ['.ofx', '.qfx', '.csv', '.txt'] as const;
export const MAX_BYTES_EXTRATO = 5 * 1024 * 1024;

export type StatusLinha = 'PENDENTE' | 'CONCILIADO' | 'IGNORADO';

export interface Importacao {
  readonly lote: string | null;
  readonly arquivo: string | null;
  readonly formato: string;
  readonly lidas: number;
  readonly novas: number;
  readonly duplicadas: number;
  readonly de: string | null;
  readonly ate: string | null;
  readonly saldoArquivo: number | null;
  readonly dataSaldoArquivo: string | null;
  readonly saldoSistema: number | null;
  readonly avisos: readonly string[];
}

export interface Sugestao {
  readonly idMovimento: number;
  readonly descricao: string;
  readonly fornecedor: string | null;
  readonly valor: number;
  readonly dataVencimento: string | null;
  readonly dataPagamento: string | null;
  readonly situacao: SituacaoMovimento;
  readonly pontos: number;
}

export interface LinhaExtrato {
  readonly id: number;
  readonly idConta: number;
  readonly conta: string;
  readonly data: string;
  /** Positivo = crédito; negativo = débito. */
  readonly valor: number;
  readonly descricao: string;
  readonly documento: string | null;
  readonly status: StatusLinha;
  readonly idMovimento: number | null;
  readonly movimento: string | null;
  readonly criouMovimento: boolean;
  readonly observacao: string | null;
  readonly lote: string;
  readonly sugestoes: readonly Sugestao[];
}

export interface PaginaExtrato {
  readonly itens: readonly LinhaExtrato[];
  readonly total: number;
  readonly pendentes: number;
  readonly conciliados: number;
  readonly ignorados: number;
  readonly creditosPendentes: number;
  readonly debitosPendentes: number;
}

const num = (r: JsonRecord, k: string): number => readNumber(r, [k]) ?? 0;
const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);
const STATUS: readonly StatusLinha[] = ['PENDENTE', 'CONCILIADO', 'IGNORADO'];
const SITUACOES: readonly SituacaoMovimento[] = ['ABERTO', 'ATRASADO', 'PAGO', 'CANCELADO'];

export function toImportacao(body: unknown): Importacao {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return {
    lote: txt(body, 'lote'),
    arquivo: txt(body, 'arquivo'),
    formato: txt(body, 'formato') ?? '',
    lidas: num(body, 'lidas'),
    novas: num(body, 'novas'),
    duplicadas: num(body, 'duplicadas'),
    de: txt(body, 'de'),
    ate: txt(body, 'ate'),
    saldoArquivo: readNumber(body, ['saldoArquivo']),
    dataSaldoArquivo: txt(body, 'dataSaldoArquivo'),
    saldoSistema: readNumber(body, ['saldoSistema']),
    avisos: Array.isArray(body['avisos']) ? body['avisos'].filter((a): a is string => typeof a === 'string') : [],
  };
}

function toSugestao(v: unknown): Sugestao | null {
  if (!isRecord(v)) return null;
  const id = readNumber(v, ['idMovimento']);
  const s = txt(v, 'situacao');
  if (id === null) return null;
  return {
    idMovimento: id,
    descricao: txt(v, 'descricao') ?? '',
    fornecedor: txt(v, 'fornecedor'),
    valor: num(v, 'valor'),
    dataVencimento: txt(v, 'dataVencimento'),
    dataPagamento: txt(v, 'dataPagamento'),
    situacao: SITUACOES.includes(s as SituacaoMovimento) ? (s as SituacaoMovimento) : 'ABERTO',
    pontos: num(v, 'pontos'),
  };
}

export function toLinha(body: unknown): LinhaExtrato {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  const id = readNumber(body, ['id']);
  const data = txt(body, 'data');
  const st = txt(body, 'status');
  if (id === null || data === null) throw new UnexpectedResponseError();
  return {
    id,
    idConta: num(body, 'idConta'),
    conta: txt(body, 'conta') ?? '',
    data,
    valor: num(body, 'valor'),
    descricao: txt(body, 'descricao') ?? '',
    documento: txt(body, 'documento'),
    status: STATUS.includes(st as StatusLinha) ? (st as StatusLinha) : 'PENDENTE',
    idMovimento: readNumber(body, ['idMovimento']),
    movimento: txt(body, 'movimento'),
    criouMovimento: body['criouMovimento'] === true,
    observacao: txt(body, 'observacao'),
    lote: txt(body, 'lote') ?? '',
    sugestoes: (Array.isArray(body['sugestoes']) ? body['sugestoes'] : []).map(toSugestao).filter((s): s is Sugestao => s !== null),
  };
}

export function toPaginaExtrato(body: unknown): PaginaExtrato {
  if (!isRecord(body) || !Array.isArray(body['itens'])) throw new UnexpectedResponseError();
  const c: JsonRecord = isRecord(body['contagem']) ? body['contagem'] : {};
  return {
    itens: body['itens'].map(toLinha),
    total: num(body, 'total'),
    pendentes: num(c, 'pendentes'),
    conciliados: num(c, 'conciliados'),
    ignorados: num(c, 'ignorados'),
    creditosPendentes: num(c, 'creditosPendentes'),
    debitosPendentes: num(c, 'debitosPendentes'),
  };
}

/** Verifica o arquivo antes de enviar. */
export function problemaArquivo(f: { name: string; size: number }): string | null {
  const n = f.name.toLowerCase();
  if (!EXTENSOES_EXTRATO.some((e) => n.endsWith(e))) return 'Envie um arquivo OFX ou CSV.';
  if (f.size === 0) return 'O arquivo está vazio.';
  if (f.size > MAX_BYTES_EXTRATO) return 'O arquivo passa de 5 MB.';
  return null;
}

/** Corpo multipart (o arquivo nunca vai dentro de JSON). */
export function corpoImportacao(arquivo: File, idConta: number): FormData {
  const fd = new FormData();
  fd.append('arquivo', arquivo, arquivo.name);
  fd.append('idConta', String(idConta));
  return fd;
}

export interface FiltroExtrato {
  readonly conta: number | null;
  readonly status: StatusLinha | '';
  readonly de: string;
  readonly ate: string;
  readonly texto: string;
  readonly lote: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function filtroExtratoDaUrl(p: { get(n: string): string | null }): FiltroExtrato {
  const conta = Number(p.get('conta'));
  const st = (p.get('status') ?? 'PENDENTE').toUpperCase();
  const de = p.get('de') ?? '';
  const ate = p.get('ate') ?? '';
  return {
    conta: Number.isSafeInteger(conta) && conta > 0 ? conta : null,
    status: st === 'TODOS' ? '' : STATUS.includes(st as StatusLinha) ? (st as StatusLinha) : 'PENDENTE',
    de: DATA.test(de) ? de : '',
    ate: DATA.test(ate) ? ate : '',
    texto: (p.get('busca') ?? '').trim(),
    lote: (p.get('lote') ?? '').trim(),
  };
}

export function paramsExtrato(f: FiltroExtrato, pagina: number, tamanho: number): HttpParams {
  let p = new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
  if (f.conta !== null) p = p.set('conta', f.conta);
  if (f.status) p = p.set('status', f.status);
  if (f.de) p = p.set('de', f.de);
  if (f.ate) p = p.set('ate', f.ate);
  if (f.texto) p = p.set('texto', f.texto);
  if (f.lote) p = p.set('lote', f.lote);
  return p;
}
