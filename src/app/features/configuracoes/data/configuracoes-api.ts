/**
 * Administração › Configurações (ConfiguracoesController, back-novo).
 *
 * CONFIGURACOES_TABELAS
 *   GET    configuracoes/tabelas                     catálogo das tabelas de apoio
 *   GET    configuracoes/tabelas/{chave}             itens
 *   POST   configuracoes/tabelas/{chave}             {nome, sigla?, idPai?}
 *   PUT    configuracoes/tabelas/{chave}/{id}        {nome, sigla?, idPai?}
 *   DELETE configuracoes/tabelas/{chave}/{id}        409 se estiver em uso
 * CONFIGURACOES_APARENCIA
 *   GET/PUT configuracoes/aparencia                  {corPrincipal, corEscura} (null = padrão)
 * LOGS_VER
 *   GET    configuracoes/logs/{erros|acessos|relatorios|deferimentos}?de=&ate=&texto=&pagina=&tamanho=
 *   GET    configuracoes/logs/erros/{id}
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { normalizarHex } from '../../../core/config/cores-sistema';
import { TERMOS } from '../../../core/config/terminologia';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';

export const CONFIGURACOES_API = {
  tabelas: '/configuracoes/tabelas',
  tabela: (chave: string) => `/configuracoes/tabelas/${encodeURIComponent(chave)}`,
  item: (chave: string, id: number) => `/configuracoes/tabelas/${encodeURIComponent(chave)}/${id}`,
  aparencia: '/configuracoes/aparencia',
  isencoes: '/configuracoes/isencoes',
  isencao: (idTipoSocio: number) => `/configuracoes/isencoes/${idTipoSocio}`,
  logs: (tipo: TipoLog) => `/configuracoes/logs/${tipo}`,
  erro: (id: number) => `/configuracoes/logs/erros/${id}`,
} as const;

export const NOME_MAX = 120;
export const SIGLA_MAX = 20;

const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);
const lista = (body: unknown): unknown[] => {
  if (!Array.isArray(body)) throw new UnexpectedResponseError();
  return body;
};

// --- Tabelas de apoio ---------------------------------------------------------------------

export type GrupoTabela = 'CADASTRO' | 'COLABORADORES' | 'FINANCEIRO' | 'JURIDICO' | 'CONVENIOS' | 'OUTROS';

export const GRUPOS_TABELA: readonly { readonly key: GrupoTabela; readonly nome: string }[] = [
  { key: 'CADASTRO', nome: `Cadastro de ${TERMOS.membrosMin}` },
  { key: 'COLABORADORES', nome: 'Colaboradores' },
  { key: 'FINANCEIRO', nome: 'Financeiro' },
  { key: 'JURIDICO', nome: 'Jurídico' },
  { key: 'CONVENIOS', nome: 'Convênios e parceiros' },
  { key: 'OUTROS', nome: 'Outras' },
];

export interface TabelaApoio {
  readonly chave: string;
  readonly titulo: string;
  readonly grupo: GrupoTabela;
  readonly temSigla: boolean;
  readonly chavePai: string | null;
  readonly tituloPai: string | null;
  readonly renomeavel: boolean;
  readonly aviso: string | null;
}

export interface ItemTabela {
  readonly id: number;
  readonly nome: string;
  readonly sigla: string | null;
  readonly idPai: number | null;
  readonly nomePai: string | null;
  readonly protegido: boolean;
}

const GRUPOS = GRUPOS_TABELA.map((g) => g.key);

export function toTabelas(body: unknown): TabelaApoio[] {
  return lista(body)
    .filter(isRecord)
    .map((r) => {
      const chave = txt(r, 'chave');
      const titulo = txt(r, 'titulo');
      if (!chave || !titulo) return null;
      const g = txt(r, 'grupo') as GrupoTabela | null;
      return {
        chave,
        titulo,
        grupo: g && GRUPOS.includes(g) ? g : 'OUTROS',
        temSigla: r['temSigla'] === true,
        chavePai: txt(r, 'chavePai'),
        tituloPai: txt(r, 'tituloPai'),
        renomeavel: r['renomeavel'] !== false,
        aviso: txt(r, 'aviso'),
      } satisfies TabelaApoio;
    })
    .filter((t): t is TabelaApoio => t !== null);
}

export function toItem(body: unknown): ItemTabela {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  const id = readNumber(body, ['id']);
  if (id === null) throw new UnexpectedResponseError();
  return {
    id,
    nome: txt(body, 'nome') ?? '',
    sigla: txt(body, 'sigla'),
    idPai: readNumber(body, ['idPai']),
    nomePai: txt(body, 'nomePai'),
    protegido: body['protegido'] === true,
  };
}

export function toItens(body: unknown): ItemTabela[] {
  return lista(body).map(toItem);
}

/** Corpo do POST/PUT: em maiúsculas, sem espaços sobrando; nunca leva id. */
export function corpoItem(t: TabelaApoio, v: { nome: string; sigla: string; idPai: number | null }): Record<string, unknown> {
  const limpa = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();
  const corpo: Record<string, unknown> = { nome: limpa(v.nome) };
  if (t.temSigla) corpo['sigla'] = limpa(v.sigla) || null;
  if (t.chavePai) corpo['idPai'] = v.idPai;
  return corpo;
}

/** Filtra itens pelo texto (nome, sigla ou pai), sem diferenciar acentos e maiúsculas. */
export function filtrarItens(itens: readonly ItemTabela[], texto: string): readonly ItemTabela[] {
  const t = semAcento(texto.trim());
  if (!t) return itens;
  return itens.filter((i) => [i.nome, i.sigla, i.nomePai].some((v) => v !== null && semAcento(v).includes(t)));
}

function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// --- Aparência ----------------------------------------------------------------------------

export interface Aparencia {
  readonly corPrincipal: string | null;
  readonly corEscura: string | null;
  readonly alteradoPor: string | null;
  readonly alteradoEm: string | null;
}

export function toAparencia(body: unknown): Aparencia {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return {
    corPrincipal: normalizarHex(body['corPrincipal']),
    corEscura: normalizarHex(body['corEscura']),
    alteradoPor: txt(body, 'alteradoPor'),
    alteradoEm: txt(body, 'alteradoEm'),
  };
}

// --- Logs ---------------------------------------------------------------------------------

export type TipoLog = 'acessos' | 'erros' | 'relatorios' | 'deferimentos';

export const TIPOS_LOG: readonly { readonly key: TipoLog; readonly nome: string; readonly descricao: string }[] = [
  { key: 'acessos', nome: 'Acessos', descricao: 'Entradas e saídas dos usuários no sistema.' },
  { key: 'relatorios', nome: 'Relatórios', descricao: 'Relatórios gerados, por quem e quando.' },
  { key: 'deferimentos', nome: 'Deferimentos', descricao: 'Decisões sobre pedidos de inclusão e desligamento.' },
  { key: 'erros', nome: 'Erros', descricao: 'Falhas registradas pelo sistema, com o detalhe técnico para o suporte.' },
];

export interface FiltroLog {
  readonly de: string;
  readonly ate: string;
  readonly texto: string;
}

export function paramsLog(f: FiltroLog, pagina: number, tamanho: number): HttpParams {
  let p = new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
  if (f.de) p = p.set('de', f.de);
  if (f.ate) p = p.set('ate', f.ate);
  const t = f.texto.trim();
  if (t) p = p.set('texto', t);
  return p;
}

/** Linha de log já no formato da tabela (as colunas mudam por tipo). */
export interface LinhaLog {
  readonly id: number;
  readonly dataHora: string | null;
  readonly usuario: string | null;
  readonly colunas: readonly (string | null)[];
}

export interface PaginaLog {
  readonly itens: readonly LinhaLog[];
  readonly total: number;
}

/** Cabeçalhos das colunas próprias de cada tipo (depois de Data/hora e Usuário). */
export const COLUNAS_LOG: Record<TipoLog, readonly string[]> = {
  acessos: ['Ação', 'Saída', 'IP', 'Navegador'],
  erros: ['Origem', 'Mensagem'],
  relatorios: ['Categoria', 'Descrição', 'Código'],
  deferimentos: [TERMOS.membro, 'Tipo', 'Situação', 'Motivo'],
};

function linhaLog(tipo: TipoLog, r: unknown): LinhaLog {
  if (!isRecord(r)) throw new UnexpectedResponseError();
  const id = readNumber(r, ['id']);
  if (id === null) throw new UnexpectedResponseError();
  switch (tipo) {
    case 'acessos':
      return { id, dataHora: txt(r, 'entrada'), usuario: txt(r, 'usuario'), colunas: [txt(r, 'acao'), formatarDataHora(txt(r, 'saida')), txt(r, 'ip'), txt(r, 'navegador')] };
    case 'erros':
      return { id, dataHora: txt(r, 'dataHora'), usuario: txt(r, 'usuario'), colunas: [txt(r, 'origem'), txt(r, 'mensagem')] };
    case 'relatorios':
      return { id, dataHora: txt(r, 'dataHora'), usuario: txt(r, 'usuario'), colunas: [txt(r, 'categoria'), txt(r, 'descricao'), txt(r, 'codigo')] };
    case 'deferimentos':
      return {
        id,
        dataHora: txt(r, 'dataHora'),
        usuario: txt(r, 'usuario'),
        colunas: [txt(r, 'associado'), txt(r, 'tipo'), txt(r, 'status'), txt(r, 'motivo')],
      };
  }
}

export function toPaginaLog(tipo: TipoLog, body: unknown): PaginaLog {
  if (!isRecord(body) || !Array.isArray(body['itens'])) throw new UnexpectedResponseError();
  return { itens: body['itens'].map((r) => linhaLog(tipo, r)), total: readNumber(body, ['total']) ?? 0 };
}

export interface DetalheErro {
  readonly id: number;
  readonly dataHora: string | null;
  readonly origem: string | null;
  readonly usuario: string | null;
  readonly mensagem: string | null;
  readonly detalhe: string | null;
}

export function toDetalheErro(body: unknown): DetalheErro {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  const id = readNumber(body, ['id']);
  if (id === null) throw new UnexpectedResponseError();
  return {
    id,
    dataHora: txt(body, 'dataHora'),
    origem: txt(body, 'origem'),
    usuario: txt(body, 'usuario'),
    mensagem: txt(body, 'mensagem'),
    detalhe: typeof body['detalhe'] === 'string' ? body['detalhe'] : null,
  };
}

/** "2026-12-31T14:05:09" → "31/12/2026 14:05"; vazio → null. */
export function formatarDataHora(iso: string | null): string | null {
  const d = dataHoraLocal(iso);
  if (!d) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "2026-12-31T14:05:09.123" → Date local (sem fuso, como o back grava). */
export function dataHoraLocal(iso: string | null): Date | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// --- Isenções por tipo de sócio -----------------------------------------------------------

export interface TipoIsencao {
  readonly id: number;
  readonly nome: string;
  readonly associadosAtivos: number;
  readonly convenios: readonly number[];
  readonly planosSaude: boolean;
  readonly valorIsento: number;
}

export interface ConvenioCobravel {
  readonly id: number;
  readonly nome: string;
  /** Convênio da própria entidade (senão, externo). */
  readonly propria: boolean;
  readonly valor: number;
}

export interface Isencoes {
  readonly tipos: readonly TipoIsencao[];
  readonly convenios: readonly ConvenioCobravel[];
  readonly associadosSemTipo: number;
}

export function toIsencoes(body: unknown): Isencoes {
  if (!isRecord(body) || !Array.isArray(body['tipos']) || !Array.isArray(body['convenios'])) throw new UnexpectedResponseError();
  return {
    tipos: body['tipos'].filter(isRecord).map((r) => ({
      id: readNumber(r, ['id']) ?? 0,
      nome: txt(r, 'nome') ?? '—',
      associadosAtivos: readNumber(r, ['associadosAtivos']) ?? 0,
      convenios: Array.isArray(r['convenios']) ? r['convenios'].filter((x): x is number => typeof x === 'number') : [],
      planosSaude: r['planosSaude'] === true,
      valorIsento: readNumber(r, ['valorIsento']) ?? 0,
    })).filter((t) => t.id > 0),
    convenios: body['convenios'].filter(isRecord).map((r) => ({
      id: readNumber(r, ['id']) ?? 0,
      nome: txt(r, 'nome') ?? '—',
      propria: r['propria'] === true,
      valor: readNumber(r, ['valor']) ?? 0,
    })).filter((c) => c.id > 0),
    associadosSemTipo: readNumber(body, ['associadosSemTipo']) ?? 0,
  };
}

/** Quantas regras o tipo tem (convênios isentos + planos). */
export function totalIsencoes(t: Pick<TipoIsencao, 'convenios' | 'planosSaude'>): number {
  return t.convenios.length + (t.planosSaude ? 1 : 0);
}

/** Corpo do PUT: ids únicos e ordenados. */
export function corpoIsencao(convenios: Iterable<number>, planosSaude: boolean): { convenios: number[]; planosSaude: boolean } {
  return { convenios: [...new Set(convenios)].sort((a, b) => a - b), planosSaude };
}
