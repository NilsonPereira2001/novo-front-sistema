/**
 * Relatórios financeiros (RelatorioFinanceiroController, PR #8 do back-novo) · permissão RELATORIO_FINANCEIRO.
 *
 *   GET relatorios/financeiro/opcoes
 *   GET relatorios/financeiro/associados?texto=                 (extrato; CPF mascarado)
 *   GET relatorios/financeiro/{tipo}?{filtros}&pagina=&tamanho=  → prévia: colunas, linhas, total, filtros, totais
 *   GET relatorios/financeiro/{tipo}/arquivo?{filtros}&formato=pdf|xls|csv
 *
 * Cada arquivo recebe um ID único (cabeçalho X-Id-Relatorio) e fica no log de relatórios.
 * Situações dos débitos: as mesmas da tela de lançamentos. Totais não somam cancelados.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { IconName } from '../../../shared/components/icon/icon';
import { isRecord, readNumber, readString } from '../../../shared/utils/json-read';
import { LeitorParams } from '../associados/relatorio-associados-api';

export const RELATORIO_FINANCEIRO_API = {
  opcoes: '/relatorios/financeiro/opcoes',
  associados: '/relatorios/financeiro/associados',
  previa: (tipo: TipoRelatorio) => `/relatorios/financeiro/${tipo}`,
  arquivo: (tipo: TipoRelatorio) => `/relatorios/financeiro/${tipo}/arquivo`,
} as const;

// --- Tipos e filtros -------------------------------------------------------------------

export type TipoRelatorio =
  | 'lancamento'
  | 'lancamentos'
  | 'arrecadacao'
  | 'aderentes'
  | 'extrato'
  | 'inadimplentes'
  | 'recebimentos'
  | 'creditos';

export type CampoFiltro =
  | 'lancamento'
  | 'ano'
  | 'situacao'
  | 'convenios'
  | 'formasPagamento'
  | 'associado'
  | 'periodo'
  | 'situacaoAssociado'
  | 'adesao'
  | 'minimoDebitos'
  | 'texto';

export interface DefinicaoRelatorio {
  readonly key: TipoRelatorio;
  readonly titulo: string;
  readonly descricao: string;
  readonly icone: IconName;
  readonly campos: readonly CampoFiltro[];
  readonly obrigatorios: readonly CampoFiltro[];
  /** Rótulo do período (quando usa `periodo`). */
  readonly periodo?: string;
  /** Rótulo das formas de pagamento (do associado ou do pagamento). */
  readonly formas?: string;
}

export const RELATORIOS: readonly DefinicaoRelatorio[] = [
  {
    key: 'lancamento', titulo: 'Débitos do lançamento', icone: 'receipt',
    descricao: 'Todos os débitos gerados num lançamento, com origem, valor, situação e pagamento.',
    campos: ['lancamento', 'situacao', 'convenios', 'formasPagamento', 'texto'], obrigatorios: ['lancamento'],
    formas: 'Forma de pagamento do associado',
  },
  {
    key: 'lancamentos', titulo: 'Resumo dos lançamentos', icone: 'bar-chart',
    descricao: 'Um lançamento por linha: total, pago, a receber, atrasado e % recebido.',
    campos: ['ano'], obrigatorios: [],
  },
  {
    key: 'arrecadacao', titulo: 'Arrecadação por convênio', icone: 'briefcase',
    descricao: 'Total, pago e pendente por convênio, plano, acordo ou mensalidade, no período ou num lançamento.',
    campos: ['lancamento', 'periodo', 'convenios'], obrigatorios: [], periodo: 'Débitos gerados',
  },
  {
    key: 'aderentes', titulo: 'Aderentes de convênio', icone: 'users',
    descricao: 'Quem aderiu a cada convênio, com situação, datas de adesão e exclusão e valor mensal.',
    campos: ['convenios', 'adesao', 'situacaoAssociado', 'texto'], obrigatorios: [],
  },
  {
    key: 'extrato', titulo: 'Extrato do associado', icone: 'file-text',
    descricao: 'Débitos de um associado no período, com pagamentos e crédito disponível.',
    campos: ['associado', 'periodo', 'situacao'], obrigatorios: ['associado'], periodo: 'Débitos gerados',
  },
  {
    key: 'inadimplentes', titulo: 'Inadimplentes', icone: 'alert-circle',
    descricao: 'Associados com débitos atrasados (em aberto ou não debitados), do maior valor ao menor.',
    campos: ['convenios', 'formasPagamento', 'situacaoAssociado', 'minimoDebitos', 'texto'], obrigatorios: [],
    formas: 'Forma de pagamento do associado',
  },
  {
    key: 'recebimentos', titulo: 'Recebimentos', icone: 'arrow-down-circle',
    descricao: 'Pagamentos recebidos no período (padrão: mês atual), com total por forma de pagamento.',
    campos: ['periodo', 'formasPagamento', 'convenios', 'texto'], obrigatorios: [], periodo: 'Pagos',
    formas: 'Forma do pagamento',
  },
  {
    key: 'creditos', titulo: 'Créditos de associados', icone: 'award',
    descricao: 'Associados com crédito disponível para abater débitos.',
    campos: ['situacaoAssociado', 'formasPagamento', 'texto'], obrigatorios: [],
    formas: 'Forma de pagamento do associado',
  },
];

export function definicao(tipo: string | null | undefined): DefinicaoRelatorio | null {
  return RELATORIOS.find((r) => r.key === tipo) ?? null;
}

export const SITUACOES_DEBITO = [
  { valor: 'PENDENTE', nome: 'Pendentes (a receber + atrasados)' },
  { valor: 'A_RECEBER', nome: 'A receber' },
  { valor: 'ATRASADO', nome: 'Atrasados' },
  { valor: 'PAGO', nome: 'Pagos' },
  { valor: 'OUTROS', nome: 'Anistiados / renegociados' },
  { valor: 'CANCELADO', nome: 'Cancelados' },
] as const;

export interface FiltroFin {
  readonly lancamento: number | null;
  readonly ano: number | null;
  readonly situacao: string;
  readonly convenios: readonly number[];
  readonly formasPagamento: readonly number[];
  readonly associado: number | null;
  readonly de: string;
  readonly ate: string;
  readonly situacaoAssociado: '' | 'ATIVO' | 'RESTRICAO';
  readonly adesao: '' | 'ATIVO' | 'DESLIGADO';
  readonly minimoDebitos: number | null;
  readonly texto: string;
}

export const FILTRO_FIN_VAZIO: FiltroFin = {
  lancamento: null, ano: null, situacao: '', convenios: [], formasPagamento: [], associado: null, de: '', ate: '',
  situacaoAssociado: '', adesao: '', minimoDebitos: null, texto: '',
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function inteiro(v: string | null, min: number, max: number): number | null {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** URL → filtro (valores inválidos são ignorados). */
export function filtroFinDaUrl(p: LeitorParams): FiltroFin {
  const ids = (k: string) => [...new Set(p.getAll(k).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
  const de = p.get('de') ?? '';
  const ate = p.get('ate') ?? '';
  const sa = p.get('situacaoAssociado');
  const ad = p.get('adesao');
  const sit = p.get('situacao') ?? '';
  return {
    lancamento: inteiro(p.get('lancamento'), 1, Number.MAX_SAFE_INTEGER),
    ano: inteiro(p.get('ano'), 1990, 2100),
    situacao: SITUACOES_DEBITO.some((s) => s.valor === sit) ? sit : '',
    convenios: ids('convenios'),
    formasPagamento: ids('formasPagamento'),
    associado: inteiro(p.get('associado'), 1, Number.MAX_SAFE_INTEGER),
    de: ISO.test(de) ? de : '',
    ate: ISO.test(ate) ? ate : '',
    situacaoAssociado: sa === 'ATIVO' || sa === 'RESTRICAO' ? sa : '',
    adesao: ad === 'ATIVO' || ad === 'DESLIGADO' ? ad : '',
    minimoDebitos: inteiro(p.get('minimoDebitos'), 1, 999),
    texto: (p.get('texto') ?? '').trim(),
  };
}

/** Pares [nome, valor] só dos campos que o tipo usa e que estão preenchidos. */
export function paresFin(f: FiltroFin, d: DefinicaoRelatorio): [string, string][] {
  const out: [string, string][] = [];
  const usa = (c: CampoFiltro) => d.campos.includes(c);
  if (usa('lancamento') && f.lancamento !== null) out.push(['lancamento', String(f.lancamento)]);
  if (usa('ano') && f.ano !== null) out.push(['ano', String(f.ano)]);
  if (usa('situacao') && f.situacao) out.push(['situacao', f.situacao]);
  if (usa('convenios')) for (const id of f.convenios) out.push(['convenios', String(id)]);
  if (usa('formasPagamento')) for (const id of f.formasPagamento) out.push(['formasPagamento', String(id)]);
  if (usa('associado') && f.associado !== null) out.push(['associado', String(f.associado)]);
  if (usa('periodo')) {
    if (ISO.test(f.de)) out.push(['de', f.de]);
    if (ISO.test(f.ate)) out.push(['ate', f.ate]);
  }
  if (usa('situacaoAssociado') && f.situacaoAssociado) out.push(['situacaoAssociado', f.situacaoAssociado]);
  if (usa('adesao') && f.adesao) out.push(['adesao', f.adesao]);
  if (usa('minimoDebitos') && f.minimoDebitos !== null) out.push(['minimoDebitos', String(f.minimoDebitos)]);
  if (usa('texto') && f.texto.trim()) out.push(['texto', f.texto.trim()]);
  return out;
}

export function queryFin(tipo: TipoRelatorio, f: FiltroFin): Record<string, string | string[]> {
  const q: Record<string, string | string[]> = { tipo };
  const d = definicao(tipo);
  if (!d) return q;
  for (const [k, v] of paresFin(f, d)) {
    const atual = q[k];
    q[k] = atual === undefined ? v : Array.isArray(atual) ? [...atual, v] : [atual, v];
  }
  return q;
}

export function paramsFin(f: FiltroFin, d: DefinicaoRelatorio, extra: Record<string, string | number> = {}): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of paresFin(f, d)) p = p.append(k, v);
  for (const [k, v] of Object.entries(extra)) p = p.set(k, String(v));
  return p;
}

/** Campos obrigatórios que faltam (para avisar antes de consultar). */
export function faltando(f: FiltroFin, d: DefinicaoRelatorio): CampoFiltro[] {
  return d.obrigatorios.filter((c) => (c === 'lancamento' ? f.lancamento === null : c === 'associado' ? f.associado === null : false));
}

export function errosFin(f: FiltroFin, d: DefinicaoRelatorio): string[] {
  const e: string[] = [];
  if (d.campos.includes('periodo') && f.de && f.ate && f.ate < f.de) e.push('Período: a data final é anterior à inicial.');
  for (const c of faltando(f, d)) e.push(c === 'lancamento' ? 'Escolha o lançamento.' : 'Escolha o associado.');
  return e;
}

// --- Opções ----------------------------------------------------------------------------

export interface LancamentoOpcao {
  readonly id: number;
  readonly nsa: number;
  readonly dataGeracao: string | null;
  readonly fechado: boolean;
}

export interface OpcaoFin {
  readonly id: number;
  readonly nome: string;
}

export interface OpcoesFin {
  readonly lancamentos: readonly LancamentoOpcao[];
  readonly convenios: readonly OpcaoFin[];
  readonly formasPagamento: readonly OpcaoFin[];
}

const lista = (raw: unknown) => (Array.isArray(raw) ? raw.filter(isRecord) : []);

function opcoes(raw: unknown): OpcaoFin[] {
  return lista(raw).flatMap((r) => {
    const id = readNumber(r, ['id']);
    const nome = readString(r, ['nome']);
    return id === null || !nome ? [] : [{ id, nome }];
  });
}

export function toOpcoesFin(body: unknown): OpcoesFin {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return {
    lancamentos: lista(body['lancamentos']).flatMap((r) => {
      const id = readNumber(r, ['id']);
      const nsa = readNumber(r, ['nsa']);
      const d = readString(r, ['dataGeracao']);
      return id === null || nsa === null ? [] : [{ id, nsa, dataGeracao: d && ISO.test(d.slice(0, 10)) ? d.slice(0, 10) : null, fechado: r['fechado'] === true }];
    }),
    convenios: opcoes(body['convenios']),
    formasPagamento: opcoes(body['formasPagamento']),
  };
}

export interface AssociadoBusca {
  readonly id: number;
  readonly nome: string;
  readonly matricula: string | null;
  readonly cpf: string | null;
  readonly situacao: string | null;
}

export function toAssociados(body: unknown): AssociadoBusca[] {
  return lista(body).flatMap((r) => {
    const id = readNumber(r, ['id']);
    const nome = readString(r, ['nome']);
    return id === null || !nome
      ? []
      : [{ id, nome, matricula: readString(r, ['matricula']), cpf: readString(r, ['cpf']), situacao: readString(r, ['situacao']) }];
  });
}

// --- Prévia ----------------------------------------------------------------------------

export type TipoColuna = 'TEXTO' | 'NUMERO' | 'MOEDA' | 'PERCENTUAL' | 'DATA';

export interface ColunaPrevia {
  readonly key: string;
  readonly titulo: string;
  readonly tipo: TipoColuna;
}

export type Valor = string | number | null;

export interface Previa {
  readonly titulo: string;
  readonly colunas: readonly ColunaPrevia[];
  readonly linhas: readonly (readonly Valor[])[];
  readonly total: number;
  readonly pagina: number;
  readonly tamanho: number;
  readonly filtros: readonly string[];
  readonly totais: readonly string[];
}

const TIPOS_COLUNA: readonly TipoColuna[] = ['TEXTO', 'NUMERO', 'MOEDA', 'PERCENTUAL', 'DATA'];
const textos = (raw: unknown) => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);

export function toPrevia(body: unknown): Previa {
  if (!isRecord(body) || !Array.isArray(body['colunas']) || !Array.isArray(body['linhas'])) throw new UnexpectedResponseError();
  const colunas = lista(body['colunas']).flatMap((c) => {
    const key = readString(c, ['key']);
    const titulo = readString(c, ['titulo']);
    const tipo = readString(c, ['tipo']) as TipoColuna | null;
    return key && titulo ? [{ key, titulo, tipo: tipo && TIPOS_COLUNA.includes(tipo) ? tipo : 'TEXTO' }] : [];
  });
  const linhas = body['linhas'].filter(Array.isArray).map((l: unknown[]) =>
    colunas.map((_, i) => {
      const v = l[i];
      return typeof v === 'string' || typeof v === 'number' ? v : null;
    }),
  );
  return {
    titulo: readString(body, ['titulo']) ?? 'Relatório',
    colunas,
    linhas,
    total: readNumber(body, ['total']) ?? linhas.length,
    pagina: readNumber(body, ['pagina']) ?? 0,
    tamanho: readNumber(body, ['tamanho']) ?? linhas.length,
    filtros: textos(body['filtros']),
    totais: textos(body['totais']),
  };
}

const MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const PERCENTUAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Valor da prévia formatado pelo tipo da coluna. */
export function formatarValor(v: Valor, tipo: TipoColuna): string {
  if (v === null || v === '') return '';
  if (tipo === 'MOEDA' && typeof v === 'number') return MOEDA.format(v);
  if (tipo === 'PERCENTUAL' && typeof v === 'number') return `${PERCENTUAL.format(v)}%`;
  if (tipo === 'DATA' && typeof v === 'string' && ISO.test(v.slice(0, 10))) return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  return String(v);
}

export function rotuloLancamento(l: LancamentoOpcao): string {
  const data = l.dataGeracao ? ` · ${l.dataGeracao.slice(8, 10)}/${l.dataGeracao.slice(5, 7)}/${l.dataGeracao.slice(0, 4)}` : '';
  return `NSA ${l.nsa}${data}${l.fechado ? ' · fechado' : ' · aberto'}`;
}
