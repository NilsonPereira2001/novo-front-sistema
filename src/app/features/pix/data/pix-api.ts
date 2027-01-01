/**
 * Pix Automático (PixController, back-novo). Permissão FINANCEIRO_PIX.
 *
 * Autorização (recorrência): o associado lê o QR Code ou cola o código no app do banco e autoriza os débitos mensais.
 * Cobrança: uma por mês com os débitos do ciclo, enviada ao banco de 10 a 2 dias antes do vencimento.
 * Desligado até PIX_ATIVO=true e credenciais completas no .env do back (o painel diz o que falta).
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';

export const PIX_API = {
  painel: '/pix/painel',
  recorrencias: '/pix/recorrencias',
  cobrancas: '/pix/cobrancas',
  candidatos: '/pix/candidatos',
  qrCode: (id: number) => `/pix/recorrencias/${id}/qrcode`,
  atualizarRecorrencia: (id: number) => `/pix/recorrencias/${id}/atualizar`,
  cancelarRecorrencia: (id: number) => `/pix/recorrencias/${id}/cancelar`,
  gerar: '/pix/cobrancas/gerar',
  atualizarCobranca: (id: number) => `/pix/cobrancas/${id}/atualizar`,
  cancelarCobranca: (id: number) => `/pix/cobrancas/${id}/cancelar`,
  sincronizar: '/pix/sincronizar',
  webhook: '/pix/configurar-webhook',
} as const;

export type Tom = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export const STATUS_RECORRENCIA: readonly { key: string; nome: string; tom: Tom }[] = [
  { key: 'CRIADA', nome: 'Aguardando o associado', tom: 'warning' },
  { key: 'APROVADA', nome: 'Autorizada', tom: 'success' },
  { key: 'REJEITADA', nome: 'Recusada', tom: 'danger' },
  { key: 'CANCELADA', nome: 'Cancelada', tom: 'neutral' },
  { key: 'EXPIRADA', nome: 'Expirada', tom: 'neutral' },
  { key: 'ERRO', nome: 'Erro no envio', tom: 'danger' },
];

export const STATUS_COBRANCA: readonly { key: string; nome: string; tom: Tom }[] = [
  { key: 'AGUARDANDO_ENVIO', nome: 'Aguardando envio', tom: 'info' },
  { key: 'CRIADA', nome: 'No banco', tom: 'info' },
  { key: 'ATIVA', nome: 'No banco', tom: 'info' },
  { key: 'CONCLUIDA', nome: 'Paga', tom: 'success' },
  { key: 'REJEITADA', nome: 'Não paga', tom: 'danger' },
  { key: 'CANCELADA', nome: 'Cancelada', tom: 'neutral' },
  { key: 'EXPIRADA', nome: 'Expirada', tom: 'neutral' },
  { key: 'ERRO', nome: 'Erro no envio', tom: 'danger' },
];

export function seloStatus(lista: readonly { key: string; nome: string; tom: Tom }[], status: string): { nome: string; tom: Tom } {
  return lista.find((s) => s.key === status) ?? { nome: status || '—', tom: 'neutral' };
}

export interface Painel {
  ativo: boolean;
  operante: boolean;
  pendencias: string[];
  webhook: boolean;
  diaVencimento: number;
  retentativa: string;
  recorrencias: Record<string, number>;
  idCiclo: number | null;
  nsaCiclo: number | null;
  cobrancas: Record<string, number>;
  valorPago: number;
  valorAberto: number;
}

export interface Recorrencia {
  id: number;
  idAssociado: number;
  idPessoa: number | null;
  nome: string;
  cpf: string | null;
  idRec: string | null;
  status: string;
  contrato: string | null;
  dataInicial: string | null;
  copiaECola: string | null;
  mensagem: string | null;
  atualizadaEm: string | null;
}

export interface Cobranca {
  id: number;
  idAssociado: number;
  idPessoa: number | null;
  nome: string;
  cpf: string | null;
  txid: string | null;
  valor: number;
  dataVencimento: string | null;
  status: string;
  dataPagamento: string | null;
  mensagem: string | null;
  nsa: number | null;
  debitos: number;
}

export interface Candidato {
  idAssociado: number;
  nome: string;
  cpf: string | null;
  formaPagamento: string | null;
  recorrencia: string | null;
}

export interface Pagina<T> {
  itens: T[];
  total: number;
}

export interface Geracao {
  nsa: number | null;
  criadas: number;
  valor: number;
  enviadas: number;
  vencimento: string | null;
}

export interface Sincronizacao {
  recorrencias: number;
  cobrancas: number;
  enviadas: number;
  erros: number;
}

function rec(v: unknown): JsonRecord {
  if (!isRecord(v)) throw new UnexpectedResponseError();
  return v;
}

function id(r: JsonRecord, k: string): number {
  const n = readNumber(r, [k]);
  if (n === null) throw new UnexpectedResponseError();
  return n;
}

function contagem(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isRecord(v)) for (const [k, n] of Object.entries(v)) if (typeof n === 'number') out[k] = n;
  return out;
}

export function toPainel(v: unknown): Painel {
  const r = rec(v);
  return {
    ativo: r['ativo'] === true,
    operante: r['operante'] === true,
    pendencias: Array.isArray(r['pendencias']) ? r['pendencias'].filter((p): p is string => typeof p === 'string') : [],
    webhook: r['webhook'] === true,
    diaVencimento: readNumber(r, ['diaVencimento']) ?? 10,
    retentativa: readString(r, ['retentativa']) ?? '',
    recorrencias: contagem(r['recorrencias']),
    idCiclo: readNumber(r, ['idCiclo']),
    nsaCiclo: readNumber(r, ['nsaCiclo']),
    cobrancas: contagem(r['cobrancas']),
    valorPago: readNumber(r, ['valorPago']) ?? 0,
    valorAberto: readNumber(r, ['valorAberto']) ?? 0,
  };
}

export function toRecorrencia(v: unknown): Recorrencia {
  const r = rec(v);
  return {
    id: id(r, 'id'),
    idAssociado: id(r, 'idAssociado'),
    idPessoa: readNumber(r, ['idPessoa']),
    nome: readString(r, ['nome']) ?? '—',
    cpf: readString(r, ['cpf']),
    idRec: readString(r, ['idRec']),
    status: readString(r, ['status']) ?? '',
    contrato: readString(r, ['contrato']),
    dataInicial: readString(r, ['dataInicial']),
    copiaECola: readString(r, ['copiaECola']),
    mensagem: readString(r, ['mensagem']),
    atualizadaEm: readString(r, ['atualizadaEm']),
  };
}

export function toCobranca(v: unknown): Cobranca {
  const r = rec(v);
  return {
    id: id(r, 'id'),
    idAssociado: id(r, 'idAssociado'),
    idPessoa: readNumber(r, ['idPessoa']),
    nome: readString(r, ['nome']) ?? '—',
    cpf: readString(r, ['cpf']),
    txid: readString(r, ['txid']),
    valor: readNumber(r, ['valor']) ?? 0,
    dataVencimento: readString(r, ['dataVencimento']),
    status: readString(r, ['status']) ?? '',
    dataPagamento: readString(r, ['dataPagamento']),
    mensagem: readString(r, ['mensagem']),
    nsa: readNumber(r, ['nsa']),
    debitos: readNumber(r, ['debitos']) ?? 0,
  };
}

function toPagina<T>(v: unknown, item: (x: unknown) => T): Pagina<T> {
  const r = rec(v);
  if (!Array.isArray(r['itens'])) throw new UnexpectedResponseError();
  return { itens: r['itens'].map(item), total: readNumber(r, ['total']) ?? 0 };
}

export const toPaginaRecorrencias = (v: unknown) => toPagina(v, toRecorrencia);
export const toPaginaCobrancas = (v: unknown) => toPagina(v, toCobranca);

export function toCandidatos(v: unknown): Candidato[] {
  if (!Array.isArray(v)) throw new UnexpectedResponseError();
  return v.map((x) => {
    const r = rec(x);
    return {
      idAssociado: id(r, 'idAssociado'),
      nome: readString(r, ['nome']) ?? '—',
      cpf: readString(r, ['cpf']),
      formaPagamento: readString(r, ['formaPagamento']),
      recorrencia: readString(r, ['recorrencia']),
    };
  });
}

export function toQrCode(v: unknown): { png: string; copiaECola: string | null } {
  const r = rec(v);
  const png = readString(r, ['pngBase64']);
  if (!png) throw new UnexpectedResponseError();
  return { png, copiaECola: readString(r, ['copiaECola']) };
}

export function toGeracao(v: unknown): Geracao {
  const r = rec(v);
  return {
    nsa: readNumber(r, ['nsa']),
    criadas: readNumber(r, ['criadas']) ?? 0,
    valor: readNumber(r, ['valor']) ?? 0,
    enviadas: readNumber(r, ['enviadas']) ?? 0,
    vencimento: readString(r, ['vencimento']),
  };
}

export function toSincronizacao(v: unknown): Sincronizacao {
  const r = rec(v);
  return {
    recorrencias: readNumber(r, ['recorrencias']) ?? 0,
    cobrancas: readNumber(r, ['cobrancas']) ?? 0,
    enviadas: readNumber(r, ['enviadas']) ?? 0,
    erros: readNumber(r, ['erros']) ?? 0,
  };
}

export function paramsLista(f: { status: string; filtro: string }, pagina: number, tamanho: number): HttpParams {
  let p = new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
  if (f.status) p = p.set('status', f.status);
  if (f.filtro.trim()) p = p.set('filtro', f.filtro.trim());
  return p;
}

/** Soma das contagens de vários status (ex.: CRIADA + ATIVA = no banco). */
export function somar(c: Record<string, number>, chaves: readonly string[]): number {
  return chaves.reduce((t, k) => t + (c[k] ?? 0), 0);
}

/** "2027-01-10" → "10/01/2027". */
export function dataBr(iso: string | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** A URL base pública que o banco vai chamar precisa ser https. */
export function urlWebhookValida(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' && !!u.hostname && !u.search && !u.hash;
  } catch {
    return false;
  }
}
