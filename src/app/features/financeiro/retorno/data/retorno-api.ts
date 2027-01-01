/**
 * Retorno do débito em conta da Caixa, SIACC 150 (RetornoSiaccController, back-novo). FINANCEIRO_LANCAMENTOS.
 * Fluxo: escolher o arquivo → análise (nada é gravado) → importar (débitos "00" ficam pagos).
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../../shared/utils/json-read';

export const RETORNO_API = {
  analise: '/financeiro/retorno-caixa/analise',
  importar: '/financeiro/retorno-caixa',
  lista: '/financeiro/retorno-caixa',
  itens: (id: number) => `/financeiro/retorno-caixa/${id}/itens`,
} as const;

export type Situacao = 'PAGO' | 'JA_PAGO' | 'RECUSADO' | 'CANCELADO' | 'DIVERGENTE' | 'NAO_ENCONTRADO';
type Tom = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export const SITUACOES: readonly { key: Situacao; previa: string; feito: string; tom: Tom }[] = [
  { key: 'PAGO', previa: 'Vai ficar pago', feito: 'Baixado como pago', tom: 'success' },
  { key: 'JA_PAGO', previa: 'Já estava pago', feito: 'Já estava pago', tom: 'neutral' },
  { key: 'RECUSADO', previa: 'Não debitado', feito: 'Não debitado', tom: 'danger' },
  { key: 'CANCELADO', previa: 'Cancelado na Caixa', feito: 'Cancelado na Caixa', tom: 'neutral' },
  { key: 'DIVERGENTE', previa: 'Conferir', feito: 'Conferir', tom: 'warning' },
  { key: 'NAO_ENCONTRADO', previa: 'Débito não encontrado', feito: 'Débito não encontrado', tom: 'warning' },
];

export function seloSituacao(s: string, importado: boolean): { nome: string; tom: Tom } {
  const x = SITUACOES.find((i) => i.key === s);
  return x ? { nome: importado ? x.feito : x.previa, tom: x.tom } : { nome: s || '—', tom: 'neutral' };
}

export interface ItemRetorno {
  linha: number;
  idDebito: number | null;
  idPessoa: number | null;
  nome: string | null;
  debito: string | null;
  codigo: string;
  descricao: string;
  valor: number;
  data: string | null;
  situacao: string;
}

export interface OptanteRetorno {
  linha: number;
  identificacao: string;
  agencia: string;
  conta: string;
  data: string | null;
  movimento: string;
  nome: string | null;
}

export interface Analise {
  nomeArquivo: string;
  tipo: string;
  nsa: number;
  dataMovimento: string | null;
  convenio: string;
  ambiente: string;
  convenioConfere: boolean;
  acatado: boolean;
  jaImportado: boolean;
  porSituacao: Record<string, number>;
  valorDebitado: number;
  valorNaoDebitado: number;
  itens: ItemRetorno[];
  optantes: OptanteRetorno[];
  problemas: string[];
}

export interface ArquivoRetorno {
  id: number;
  nome: string;
  dataGeracao: string | null;
  nsa: number;
  tipo: string;
  nsaLancamento: number | null;
  idLancamento: number | null;
  pagos: number;
  recusados: number;
  outros: number;
  usuario: string | null;
}

function rec(v: unknown): JsonRecord {
  if (!isRecord(v)) throw new UnexpectedResponseError();
  return v;
}

function lista<T>(v: unknown, f: (x: unknown) => T): T[] {
  if (!Array.isArray(v)) throw new UnexpectedResponseError();
  return v.map(f);
}

export function toItem(v: unknown): ItemRetorno {
  const r = rec(v);
  return {
    linha: readNumber(r, ['linha']) ?? 0,
    idDebito: readNumber(r, ['idDebito']),
    idPessoa: readNumber(r, ['idPessoa']),
    nome: readString(r, ['nome']),
    debito: readString(r, ['debito']),
    codigo: readString(r, ['codigo']) ?? '',
    descricao: readString(r, ['descricao']) ?? '',
    valor: readNumber(r, ['valor']) ?? 0,
    data: readString(r, ['data']),
    situacao: readString(r, ['situacao']) ?? '',
  };
}

export const toItens = (v: unknown) => lista(v, toItem);

export function toAnalise(v: unknown): Analise {
  const r = rec(v);
  const nsa = readNumber(r, ['nsa']);
  if (nsa === null) throw new UnexpectedResponseError();
  const ps: Record<string, number> = {};
  if (isRecord(r['porSituacao'])) for (const [k, n] of Object.entries(r['porSituacao'])) if (typeof n === 'number') ps[k] = n;
  return {
    nomeArquivo: readString(r, ['nomeArquivo']) ?? '',
    tipo: readString(r, ['tipo']) ?? '',
    nsa,
    dataMovimento: readString(r, ['dataMovimento']),
    convenio: readString(r, ['convenio']) ?? '',
    ambiente: readString(r, ['ambiente']) ?? '',
    convenioConfere: r['convenioConfere'] === true,
    acatado: r['acatado'] === true,
    jaImportado: r['jaImportado'] === true,
    porSituacao: ps,
    valorDebitado: readNumber(r, ['valorDebitado']) ?? 0,
    valorNaoDebitado: readNumber(r, ['valorNaoDebitado']) ?? 0,
    itens: Array.isArray(r['itens']) ? r['itens'].map(toItem) : [],
    optantes: Array.isArray(r['optantes'])
      ? r['optantes'].map((x) => {
          const o = rec(x);
          return {
            linha: readNumber(o, ['linha']) ?? 0,
            identificacao: readString(o, ['identificacao']) ?? '',
            agencia: readString(o, ['agencia']) ?? '',
            conta: readString(o, ['conta']) ?? '',
            data: readString(o, ['data']),
            movimento: readString(o, ['movimento']) ?? '',
            nome: readString(o, ['nome']),
          };
        })
      : [],
    problemas: Array.isArray(r['problemas']) ? r['problemas'].filter((p): p is string => typeof p === 'string') : [],
  };
}

export function toImportado(v: unknown): { idArquivo: number | null; analise: Analise } {
  const r = rec(v);
  return { idArquivo: readNumber(r, ['idArquivo']), analise: toAnalise(r['analise']) };
}

export function toPaginaRetornos(v: unknown): { itens: ArquivoRetorno[]; total: number } {
  const r = rec(v);
  return {
    itens: lista(r['itens'], (x) => {
      const a = rec(x);
      const id = readNumber(a, ['id']);
      if (id === null) throw new UnexpectedResponseError();
      return {
        id,
        nome: readString(a, ['nome']) ?? '',
        dataGeracao: readString(a, ['dataGeracao']),
        nsa: readNumber(a, ['nsa']) ?? 0,
        tipo: readString(a, ['tipo']) ?? '',
        nsaLancamento: readNumber(a, ['nsaLancamento']),
        idLancamento: readNumber(a, ['idLancamento']),
        pagos: readNumber(a, ['pagos']) ?? 0,
        recusados: readNumber(a, ['recusados']) ?? 0,
        outros: readNumber(a, ['outros']) ?? 0,
        usuario: readString(a, ['usuario']),
      };
    }),
    total: readNumber(r, ['total']) ?? 0,
  };
}

export function corpoArquivo(arquivo: File): FormData {
  const fd = new FormData();
  fd.append('arquivo', arquivo, arquivo.name);
  return fd;
}

export function paramsLista(pagina: number, tamanho: number): HttpParams {
  return new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
}

/** Até 5 MB, .txt/.ret/.rem ou sem extensão. */
export function problemaArquivo(f: File | null): string | null {
  if (!f) return 'Escolha o arquivo de retorno.';
  if (f.size === 0) return 'O arquivo está vazio.';
  if (f.size > 5 * 1024 * 1024) return 'O arquivo passa de 5 MB: não parece um retorno SIACC 150.';
  const ext = f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase() : '';
  if (ext && !['txt', 'ret', 'rem', 'dat'].includes(ext)) return 'Escolha o arquivo texto do retorno (.txt ou .ret).';
  return null;
}

export function dataBr(iso: string | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
