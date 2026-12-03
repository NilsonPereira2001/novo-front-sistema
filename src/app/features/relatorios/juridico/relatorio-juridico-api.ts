/**
 * Relatórios jurídicos (RelatorioJuridicoController, PR #8 do back-novo) · permissão RELATORIO_JURIDICO.
 *
 *   GET relatorios/juridico/opcoes
 *   GET relatorios/juridico/{tipo}?{filtros}&pagina=&tamanho=  → prévia (mesmo formato dos financeiros)
 *   GET relatorios/juridico/{tipo}/arquivo?{filtros}&formato=pdf|xls|csv
 *
 * Encerrado/parado seguem o painel jurídico (parado = ativo sem movimentação há mais de 180 dias).
 * Atendimentos: data do atendimento realizado ou, se ainda não houve, a agendada.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { IconName } from '../../../shared/components/icon/icon';
import { isRecord, readNumber, readString } from '../../../shared/utils/json-read';
import { LeitorParams } from '../associados/relatorio-associados-api';

export const RELATORIO_JURIDICO_API = {
  opcoes: '/relatorios/juridico/opcoes',
  previa: (tipo: TipoRelatorioJur) => `/relatorios/juridico/${tipo}`,
  arquivo: (tipo: TipoRelatorioJur) => `/relatorios/juridico/${tipo}/arquivo`,
} as const;

export type TipoRelatorioJur =
  | 'processos'
  | 'carteira'
  | 'movimentacoes'
  | 'audiencias'
  | 'atendimentos'
  | 'produtividade'
  | 'tiposAtendimento';

export type CampoJur =
  | 'andamento'
  | 'status'
  | 'areas'
  | 'responsaveis'
  | 'periodo'
  | 'situacao'
  | 'colaboradores'
  | 'tipos'
  | 'areasAtuacao'
  | 'texto';

export interface DefinicaoJur {
  readonly key: TipoRelatorioJur;
  readonly titulo: string;
  readonly descricao: string;
  readonly icone: IconName;
  readonly campos: readonly CampoJur[];
  readonly periodo?: string;
  /** O que acontece sem período escolhido. */
  readonly periodoPadrao?: string;
  readonly texto?: string;
  readonly grupo: 'Processos' | 'Atendimentos';
}

export const RELATORIOS_JUR: readonly DefinicaoJur[] = [
  {
    key: 'processos', grupo: 'Processos', titulo: 'Processos', icone: 'scale',
    descricao: 'Lista de processos com situação, responsável, partes e há quantos dias estão sem movimentação.',
    campos: ['andamento', 'status', 'areas', 'responsaveis', 'periodo', 'texto'],
    periodo: 'Cadastrados', texto: 'Número, classe, assunto ou parte',
  },
  {
    key: 'carteira', grupo: 'Processos', titulo: 'Carteira por advogado', icone: 'briefcase',
    descricao: 'Por responsável: processos, ativos, parados, encerrados, movimentações e audiências próximas.',
    campos: ['status', 'areas', 'responsaveis'],
  },
  {
    key: 'movimentacoes', grupo: 'Processos', titulo: 'Movimentações', icone: 'history',
    descricao: 'Movimentações dos processos no período, com resumo.',
    campos: ['periodo', 'responsaveis', 'areas', 'status', 'texto'],
    periodo: 'Movimentações', periodoPadrao: 'últimos 30 dias', texto: 'Número do processo',
  },
  {
    key: 'audiencias', grupo: 'Processos', titulo: 'Audiências', icone: 'calendar',
    descricao: 'Audiências no período, com processo, tipo, situação, responsável e partes.',
    campos: ['periodo', 'responsaveis', 'areas', 'texto'],
    periodo: 'Audiências', periodoPadrao: 'próximos 30 dias', texto: 'Número do processo',
  },
  {
    key: 'atendimentos', grupo: 'Atendimentos', titulo: 'Atendimentos', icone: 'message-square',
    descricao: 'Atendimentos jurídicos no período: quem foi atendido, tipo, área, assunto, situação e por quem.',
    campos: ['periodo', 'situacao', 'colaboradores', 'tipos', 'areasAtuacao'],
    periodo: 'Atendimentos', periodoPadrao: 'mês atual',
  },
  {
    key: 'produtividade', grupo: 'Atendimentos', titulo: 'Atendimentos por colaborador', icone: 'user-check',
    descricao: 'Por colaborador: atendidos, não compareceu, agendados e % de comparecimento.',
    campos: ['periodo', 'colaboradores', 'tipos', 'areasAtuacao'],
    periodo: 'Atendimentos', periodoPadrao: 'mês atual',
  },
  {
    key: 'tiposAtendimento', grupo: 'Atendimentos', titulo: 'Atendimentos por tipo e área', icone: 'bar-chart',
    descricao: 'Quantos atendimentos de cada tipo e área, e quantos foram realizados.',
    campos: ['periodo', 'tipos', 'areasAtuacao', 'colaboradores'],
    periodo: 'Atendimentos', periodoPadrao: 'mês atual',
  },
];

export function definicaoJur(tipo: string | null | undefined): DefinicaoJur | null {
  return RELATORIOS_JUR.find((r) => r.key === tipo) ?? null;
}

export const ANDAMENTOS = [
  { valor: 'ATIVOS', nome: 'Só ativos' },
  { valor: 'PARADOS', nome: 'Só parados (+180 dias)' },
  { valor: 'ENCERRADOS', nome: 'Só encerrados' },
] as const;

export const SITUACOES_ATENDIMENTO = [
  { valor: 'ATENDIDO', nome: 'Atendidos' },
  { valor: 'NAO_ATENDIDO', nome: 'Não compareceram' },
  { valor: 'AGENDADO', nome: 'Agendados' },
] as const;

export interface FiltroJur {
  readonly andamento: string;
  readonly status: readonly string[];
  readonly areas: readonly string[];
  readonly responsaveis: readonly number[];
  readonly de: string;
  readonly ate: string;
  readonly situacao: string;
  readonly colaboradores: readonly number[];
  readonly tipos: readonly number[];
  readonly areasAtuacao: readonly number[];
  readonly texto: string;
}

export const FILTRO_JUR_VAZIO: FiltroJur = {
  andamento: '', status: [], areas: [], responsaveis: [], de: '', ate: '', situacao: '', colaboradores: [], tipos: [],
  areasAtuacao: [], texto: '',
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function filtroJurDaUrl(p: LeitorParams): FiltroJur {
  const ids = (k: string) => [...new Set(p.getAll(k).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
  const txts = (k: string) => [...new Set(p.getAll(k).map((s) => s.trim()).filter((s) => s !== ''))];
  const de = p.get('de') ?? '';
  const ate = p.get('ate') ?? '';
  const and = p.get('andamento') ?? '';
  const sit = p.get('situacao') ?? '';
  return {
    andamento: ANDAMENTOS.some((a) => a.valor === and) ? and : '',
    status: txts('status'),
    areas: txts('areas'),
    responsaveis: ids('responsaveis'),
    de: ISO.test(de) ? de : '',
    ate: ISO.test(ate) ? ate : '',
    situacao: SITUACOES_ATENDIMENTO.some((s) => s.valor === sit) ? sit : '',
    colaboradores: ids('colaboradores'),
    tipos: ids('tipos'),
    areasAtuacao: ids('areasAtuacao'),
    texto: (p.get('texto') ?? '').trim(),
  };
}

export function paresJur(f: FiltroJur, d: DefinicaoJur): [string, string][] {
  const out: [string, string][] = [];
  const usa = (c: CampoJur) => d.campos.includes(c);
  if (usa('andamento') && f.andamento) out.push(['andamento', f.andamento]);
  if (usa('status')) for (const s of f.status) out.push(['status', s]);
  if (usa('areas')) for (const s of f.areas) out.push(['areas', s]);
  if (usa('responsaveis')) for (const id of f.responsaveis) out.push(['responsaveis', String(id)]);
  if (usa('periodo')) {
    if (ISO.test(f.de)) out.push(['de', f.de]);
    if (ISO.test(f.ate)) out.push(['ate', f.ate]);
  }
  if (usa('situacao') && f.situacao) out.push(['situacao', f.situacao]);
  if (usa('colaboradores')) for (const id of f.colaboradores) out.push(['colaboradores', String(id)]);
  if (usa('tipos')) for (const id of f.tipos) out.push(['tipos', String(id)]);
  if (usa('areasAtuacao')) for (const id of f.areasAtuacao) out.push(['areasAtuacao', String(id)]);
  if (usa('texto') && f.texto.trim()) out.push(['texto', f.texto.trim()]);
  return out;
}

export function queryJur(tipo: TipoRelatorioJur, f: FiltroJur): Record<string, string | string[]> {
  const q: Record<string, string | string[]> = { tipo };
  const d = definicaoJur(tipo);
  if (!d) return q;
  for (const [k, v] of paresJur(f, d)) {
    const atual = q[k];
    q[k] = atual === undefined ? v : Array.isArray(atual) ? [...atual, v] : [atual, v];
  }
  return q;
}

export function paramsJur(f: FiltroJur, d: DefinicaoJur, extra: Record<string, string | number> = {}): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of paresJur(f, d)) p = p.append(k, v);
  for (const [k, v] of Object.entries(extra)) p = p.set(k, String(v));
  return p;
}

export function errosJur(f: FiltroJur, d: DefinicaoJur): string[] {
  const e: string[] = [];
  if (d.campos.includes('periodo') && f.de && f.ate && f.ate < f.de) e.push('Período: a data final é anterior à inicial.');
  if ((d.key === 'movimentacoes' || d.key === 'audiencias') && f.texto.trim() && f.texto.replace(/\D/g, '').length < 4) {
    e.push('Para buscar por processo, informe ao menos 4 dígitos do número.');
  }
  return e;
}

// --- Opções ----------------------------------------------------------------------------

export interface OpcaoJur {
  readonly id: number;
  readonly nome: string;
}

export interface OpcoesJur {
  readonly status: readonly string[];
  readonly areas: readonly string[];
  readonly responsaveis: readonly OpcaoJur[];
  readonly colaboradores: readonly OpcaoJur[];
  readonly tipos: readonly OpcaoJur[];
  readonly areasAtuacao: readonly OpcaoJur[];
}

function opcoes(raw: unknown): OpcaoJur[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).flatMap((r) => {
    const id = readNumber(r, ['id']);
    const nome = readString(r, ['nome']);
    return id === null || !nome ? [] : [{ id, nome }];
  });
}

const textos = (raw: unknown) => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

export function toOpcoesJur(body: unknown): OpcoesJur {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return {
    status: textos(body['status']),
    areas: textos(body['areas']),
    responsaveis: opcoes(body['responsaveis']),
    colaboradores: opcoes(body['colaboradores']),
    tipos: opcoes(body['tipos']),
    areasAtuacao: opcoes(body['areasAtuacao']),
  };
}
