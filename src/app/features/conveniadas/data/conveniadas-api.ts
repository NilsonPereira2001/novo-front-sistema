/**
 * Empresas conveniadas (ConveniadasController, back-novo).
 *
 * A associação fecha contrato com a empresa; os funcionários se associam; todo mês a empresa paga a
 * fatura com o total deles e desconta de cada um por conta própria. Fatura em aberto = dívida da empresa
 * (os funcionários ficam em dia). Ao sair da empresa, o funcionário vira associado comum.
 *
 * CONVENIADAS_VER / CONVENIADAS_GERENCIAR / CONVENIADAS_FATURAR (ver o controller).
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';

export const CONVENIADAS_API = {
  empresas: '/conveniadas/empresas',
  empresa: (id: number) => `/conveniadas/empresas/${id}`,
  encerrar: (id: number) => `/conveniadas/empresas/${id}/encerrar`,
  reativar: (id: number) => `/conveniadas/empresas/${id}/reativar`,
  funcionarios: (id: number) => `/conveniadas/empresas/${id}/funcionarios`,
  disponiveis: '/conveniadas/associados-disponiveis',
  desvincular: (idAssociado: number) => `/conveniadas/funcionarios/${idAssociado}/desvincular`,
  faturas: '/conveniadas/faturas',
  pendencia: '/conveniadas/faturas/pendencia',
  gerar: '/conveniadas/faturas/gerar',
  fatura: (id: number) => `/conveniadas/faturas/${id}`,
  pagamento: (id: number) => `/conveniadas/faturas/${id}/pagamento`,
  estorno: (id: number) => `/conveniadas/faturas/${id}/estorno`,
  cancelar: (id: number) => `/conveniadas/faturas/${id}/cancelar`,
  item: (id: number, idItem: number) => `/conveniadas/faturas/${id}/itens/${idItem}`,
  demonstrativo: (id: number) => `/conveniadas/faturas/${id}/demonstrativo`,
} as const;

const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);
const num = (r: JsonRecord, k: string): number => readNumber(r, [k]) ?? 0;
const bool = (r: JsonRecord, k: string): boolean => r[k] === true;

export interface Pagina<T> {
  readonly itens: readonly T[];
  readonly total: number;
}

function pagina<T>(body: unknown, item: (r: unknown) => T): Pagina<T> {
  if (!isRecord(body) || !Array.isArray(body['itens'])) throw new UnexpectedResponseError();
  return { itens: body['itens'].map(item), total: readNumber(body, ['total']) ?? 0 };
}

function registro(body: unknown): JsonRecord {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return body;
}

function id(r: JsonRecord, k = 'id'): number {
  const v = readNumber(r, [k]);
  if (v === null) throw new UnexpectedResponseError();
  return v;
}

// --- Formatação -------------------------------------------------------------------------

export function soDigitos(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '');
}

/** 11222333000181 → 11.222.333/0001-81 (outros tamanhos ficam como vieram). */
export function formatarCnpj(v: string | null): string {
  const d = soDigitos(v);
  if (d.length !== 14) return v ?? '';
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Máscara progressiva de CNPJ enquanto digita. */
export function mascaraCnpj(v: string): string {
  const d = soDigitos(v).slice(0, 14);
  let out = d.slice(0, 2);
  if (d.length > 2) out += '.' + d.slice(2, 5);
  if (d.length > 5) out += '.' + d.slice(5, 8);
  if (d.length > 8) out += '/' + d.slice(8, 12);
  if (d.length > 12) out += '-' + d.slice(12);
  return out;
}

export function cnpjValido(v: string): boolean {
  const c = soDigitos(v);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = (base: string, pesos: number[]) => {
    const s = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  const d1 = dv(c, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv(c, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return Number(c[12]) === d1 && Number(c[13]) === d2;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "2027-01-01" → "janeiro de 2027". */
export function nomeCompetencia(iso: string | null): string {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? '');
  if (!m) return '—';
  return `${MESES[Number(m[2]) - 1]} de ${m[1]}`;
}

/** "2027-01-10" → Date local (sem deslocar o dia pelo fuso). */
export function dia(iso: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// --- Empresas ---------------------------------------------------------------------------

export type SituacaoEmpresa = 'ATIVA' | 'ENCERRADA';

export interface EmpresaResumo {
  readonly id: number;
  readonly razaoSocial: string;
  readonly nomeFantasia: string | null;
  readonly cnpj: string | null;
  readonly situacao: SituacaoEmpresa;
  readonly dataInicio: string | null;
  readonly dataFim: string | null;
  readonly fimIndeterminado: boolean;
  readonly funcionarios: number;
  readonly faturasAbertas: number;
  readonly valorEmAberto: number;
}

const situacaoEmpresa = (r: JsonRecord): SituacaoEmpresa => (txt(r, 'situacao') === 'ENCERRADA' ? 'ENCERRADA' : 'ATIVA');

export function toEmpresaResumo(body: unknown): EmpresaResumo {
  const r = registro(body);
  return {
    id: id(r),
    razaoSocial: txt(r, 'razaoSocial') ?? '—',
    nomeFantasia: txt(r, 'nomeFantasia'),
    cnpj: txt(r, 'cnpj'),
    situacao: situacaoEmpresa(r),
    dataInicio: txt(r, 'dataInicio'),
    dataFim: txt(r, 'dataFim'),
    fimIndeterminado: bool(r, 'fimIndeterminado'),
    funcionarios: num(r, 'funcionarios'),
    faturasAbertas: num(r, 'faturasAbertas'),
    valorEmAberto: num(r, 'valorEmAberto'),
  };
}

export const toPaginaEmpresas = (b: unknown): Pagina<EmpresaResumo> => pagina(b, toEmpresaResumo);

export interface Empresa extends EmpresaResumo {
  readonly inscricaoEstadual: string | null;
  readonly inscricaoMunicipal: string | null;
  readonly cnae: string | null;
  readonly contrato: string | null;
  readonly diaVencimento: number | null;
  readonly nomeResponsavel: string | null;
  /** Mascarado (***.456.789-**). */
  readonly cpfResponsavel: string | null;
  readonly telefoneResponsavel: string | null;
  readonly emailResponsavel: string | null;
  readonly cep: string | null;
  readonly logradouro: string | null;
  readonly numero: string | null;
  readonly complemento: string | null;
  readonly bairro: string | null;
  readonly cidade: string | null;
  readonly idEstado: number | null;
  readonly uf: string | null;
  readonly motivoEncerramento: string | null;
}

export function toEmpresa(body: unknown): Empresa {
  const r = registro(body);
  return {
    ...toEmpresaResumo(r),
    inscricaoEstadual: txt(r, 'inscricaoEstadual'),
    inscricaoMunicipal: txt(r, 'inscricaoMunicipal'),
    cnae: txt(r, 'cnae'),
    contrato: txt(r, 'contrato'),
    diaVencimento: readNumber(r, ['diaVencimento']),
    nomeResponsavel: txt(r, 'nomeResponsavel'),
    cpfResponsavel: txt(r, 'cpfResponsavel'),
    telefoneResponsavel: txt(r, 'telefoneResponsavel'),
    emailResponsavel: txt(r, 'emailResponsavel'),
    cep: txt(r, 'cep'),
    logradouro: txt(r, 'logradouro'),
    numero: txt(r, 'numero'),
    complemento: txt(r, 'complemento'),
    bairro: txt(r, 'bairro'),
    cidade: txt(r, 'cidade'),
    idEstado: readNumber(r, ['idEstado']),
    uf: txt(r, 'uf'),
    motivoEncerramento: txt(r, 'motivoEncerramento'),
  };
}

export interface EmpresaFormValor {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  inscricaoEstadual: string;
  inscricaoMunicipal: string;
  cnae: string;
  contrato: string;
  dataInicio: string;
  dataFim: string;
  fimIndeterminado: boolean;
  diaVencimento: number | null;
  nomeResponsavel: string;
  cpfResponsavel: string;
  telefoneResponsavel: string;
  emailResponsavel: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  idEstado: number | null;
}

/** Corpo do POST/PUT: maiúsculas, documentos só com dígitos, vazio = null; nunca leva id. */
export function corpoEmpresa(v: EmpresaFormValor): Record<string, unknown> {
  const t = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase() || null;
  const d = (s: string) => soDigitos(s) || null;
  return {
    razaoSocial: t(v.razaoSocial),
    nomeFantasia: t(v.nomeFantasia),
    cnpj: d(v.cnpj),
    inscricaoEstadual: t(v.inscricaoEstadual),
    inscricaoMunicipal: t(v.inscricaoMunicipal),
    cnae: t(v.cnae),
    contrato: t(v.contrato),
    dataInicio: v.dataInicio || null,
    dataFim: v.fimIndeterminado ? null : v.dataFim || null,
    fimIndeterminado: v.fimIndeterminado,
    diaVencimento: v.diaVencimento,
    nomeResponsavel: t(v.nomeResponsavel),
    // CPF do responsável só vai quando digitado (o back devolve mascarado e mantém o atual se vier vazio).
    cpfResponsavel: d(v.cpfResponsavel),
    telefoneResponsavel: d(v.telefoneResponsavel),
    emailResponsavel: v.emailResponsavel.trim().toLowerCase() || null,
    cep: d(v.cep),
    logradouro: t(v.logradouro),
    numero: t(v.numero),
    complemento: t(v.complemento),
    bairro: t(v.bairro),
    cidade: t(v.cidade),
    idEstado: v.idEstado,
  };
}

export function valorDoFormulario(e: Empresa | null): EmpresaFormValor {
  return {
    razaoSocial: e?.razaoSocial ?? '',
    nomeFantasia: e?.nomeFantasia ?? '',
    cnpj: e?.cnpj ? mascaraCnpj(e.cnpj) : '',
    inscricaoEstadual: e?.inscricaoEstadual ?? '',
    inscricaoMunicipal: e?.inscricaoMunicipal ?? '',
    cnae: e?.cnae ?? '',
    contrato: e?.contrato ?? '',
    dataInicio: e?.dataInicio ?? '',
    dataFim: e?.dataFim ?? '',
    fimIndeterminado: e ? e.fimIndeterminado || !e.dataFim : true,
    diaVencimento: e?.diaVencimento ?? 10,
    nomeResponsavel: e?.nomeResponsavel ?? '',
    cpfResponsavel: '',
    telefoneResponsavel: e?.telefoneResponsavel ?? '',
    emailResponsavel: e?.emailResponsavel ?? '',
    cep: e?.cep ?? '',
    logradouro: e?.logradouro ?? '',
    numero: e?.numero ?? '',
    complemento: e?.complemento ?? '',
    bairro: e?.bairro ?? '',
    cidade: e?.cidade ?? '',
    idEstado: e?.idEstado ?? null,
  };
}

export function paramsEmpresas(filtro: string, situacao: string, pagina: number, tamanho: number): HttpParams {
  let p = new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
  if (filtro.trim()) p = p.set('filtro', filtro.trim());
  if (situacao) p = p.set('situacao', situacao);
  return p;
}

export function nomeEmpresa(e: { nomeFantasia: string | null; razaoSocial: string }): string {
  return e.nomeFantasia?.trim() || e.razaoSocial;
}

// --- Funcionários -----------------------------------------------------------------------

export interface Funcionario {
  readonly idAssociado: number;
  readonly idPessoa: number | null;
  readonly nome: string;
  /** Mascarado. */
  readonly cpf: string | null;
  /** status + restrição (sem restrição = ATIVO; com restrição = a restrição). */
  readonly situacao: string | null;
  readonly formaPagamento: string | null;
}

export function toFuncionario(body: unknown): Funcionario {
  const r = registro(body);
  return {
    idAssociado: id(r, 'idAssociado'),
    idPessoa: readNumber(r, ['idPessoa']),
    nome: txt(r, 'nome') ?? '—',
    cpf: txt(r, 'cpf'),
    situacao: txt(r, 'situacao'),
    formaPagamento: txt(r, 'formaPagamento'),
  };
}

export const toPaginaFuncionarios = (b: unknown): Pagina<Funcionario> => pagina(b, toFuncionario);

export function toFuncionarios(body: unknown): Funcionario[] {
  if (!Array.isArray(body)) throw new UnexpectedResponseError();
  return body.map(toFuncionario);
}

/** Tom do selo da situação do associado. */
export function tomSituacao(s: string | null): 'success' | 'warning' | 'danger' | 'neutral' {
  const v = (s ?? '').toUpperCase();
  if (v === 'ATIVO') return 'success';
  if (v === 'DESLIGADO') return 'neutral';
  if (v === 'INATIVO') return 'warning';
  return v ? 'danger' : 'neutral';
}

// --- Faturas ----------------------------------------------------------------------------

export type StatusFatura = 'ABERTA' | 'PAGA' | 'CANCELADA';

export interface FaturaResumo {
  readonly id: number;
  readonly idEmpresa: number;
  readonly empresa: string;
  readonly cnpj: string | null;
  readonly competencia: string | null;
  readonly vencimento: string | null;
  readonly valorTotal: number;
  readonly funcionarios: number;
  readonly status: StatusFatura;
  readonly vencida: boolean;
  readonly dataPagamento: string | null;
  readonly nsa: number | null;
}

function statusFatura(r: JsonRecord): StatusFatura {
  const s = txt(r, 'status');
  return s === 'PAGA' || s === 'CANCELADA' ? s : 'ABERTA';
}

export function toFaturaResumo(body: unknown): FaturaResumo {
  const r = registro(body);
  return {
    id: id(r),
    idEmpresa: id(r, 'idEmpresa'),
    empresa: txt(r, 'empresa') ?? '—',
    cnpj: txt(r, 'cnpj'),
    competencia: txt(r, 'competencia'),
    vencimento: txt(r, 'vencimento'),
    valorTotal: num(r, 'valorTotal'),
    funcionarios: num(r, 'funcionarios'),
    status: statusFatura(r),
    vencida: bool(r, 'vencida'),
    dataPagamento: txt(r, 'dataPagamento'),
    nsa: readNumber(r, ['nsa']),
  };
}

export const toPaginaFaturas = (b: unknown): Pagina<FaturaResumo> => pagina(b, toFaturaResumo);

export interface ItemFatura {
  readonly id: number;
  readonly idAssociado: number | null;
  readonly nome: string;
  readonly cpf: string | null;
  readonly descricao: string | null;
  readonly valor: number;
}

export interface Fatura {
  readonly resumo: FaturaResumo;
  readonly observacao: string | null;
  readonly motivoCancelamento: string | null;
  readonly criadaEm: string | null;
  readonly criadaPor: string | null;
  readonly baixadaPor: string | null;
  readonly itens: readonly ItemFatura[];
}

export function toFatura(body: unknown): Fatura {
  const r = registro(body);
  const itens = Array.isArray(r['itens']) ? r['itens'] : [];
  return {
    resumo: toFaturaResumo(r['resumo']),
    observacao: txt(r, 'observacao'),
    motivoCancelamento: txt(r, 'motivoCancelamento'),
    criadaEm: txt(r, 'criadaEm'),
    criadaPor: txt(r, 'criadaPor'),
    baixadaPor: txt(r, 'baixadaPor'),
    itens: itens.map((i) => {
      const x = registro(i);
      return {
        id: id(x),
        idAssociado: readNumber(x, ['idAssociado']),
        nome: txt(x, 'nome') ?? '—',
        cpf: txt(x, 'cpf'),
        descricao: txt(x, 'descricao'),
        valor: num(x, 'valor'),
      };
    }),
  };
}

/** Itens agrupados por funcionário, na ordem em que aparecem, com o subtotal de cada um. */
export interface GrupoFuncionario {
  readonly chave: string;
  readonly nome: string;
  readonly cpf: string | null;
  readonly idAssociado: number | null;
  readonly total: number;
  readonly itens: readonly ItemFatura[];
}

export function agruparPorFuncionario(itens: readonly ItemFatura[]): GrupoFuncionario[] {
  const mapa = new Map<string, { nome: string; cpf: string | null; idAssociado: number | null; itens: ItemFatura[] }>();
  for (const i of itens) {
    const chave = i.idAssociado !== null ? `a${i.idAssociado}` : `i${i.id}`;
    const g = mapa.get(chave) ?? { nome: i.nome, cpf: i.cpf, idAssociado: i.idAssociado, itens: [] };
    g.itens.push(i);
    mapa.set(chave, g);
  }
  return [...mapa.entries()].map(([chave, g]) => ({
    chave,
    ...g,
    total: Math.round(g.itens.reduce((s, i) => s + i.valor, 0) * 100) / 100,
  }));
}

export interface Geracao {
  readonly nsa: number | null;
  readonly faturasCriadas: number;
  readonly faturasAtualizadas: number;
  readonly debitosFaturados: number;
  readonly valorFaturado: number;
  readonly debitosEmpresaInativa: number;
}

export function toGeracao(body: unknown): Geracao {
  const r = registro(body);
  return {
    nsa: readNumber(r, ['nsa']),
    faturasCriadas: num(r, 'faturasCriadas'),
    faturasAtualizadas: num(r, 'faturasAtualizadas'),
    debitosFaturados: num(r, 'debitosFaturados'),
    valorFaturado: num(r, 'valorFaturado'),
    debitosEmpresaInativa: num(r, 'debitosEmpresaInativa'),
  };
}

export interface Pendencia {
  readonly idLancamento: number | null;
  readonly nsa: number | null;
  readonly debitos: number;
  readonly valor: number;
}

export function toPendencia(body: unknown): Pendencia {
  const r = registro(body);
  return { idLancamento: readNumber(r, ['idLancamento']), nsa: readNumber(r, ['nsa']), debitos: num(r, 'debitos'), valor: num(r, 'valor') };
}

export function paramsFaturas(f: { empresa?: number | null; status?: string; competencia?: string }, pagina: number, tamanho: number): HttpParams {
  let p = new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
  if (f.empresa) p = p.set('empresa', f.empresa);
  if (f.status) p = p.set('status', f.status);
  if (f.competencia) p = p.set('competencia', `${f.competencia}-01`);
  return p;
}

/** Rótulo e tom do selo da fatura (vencida é ABERTA com vencimento passado). */
export function seloFatura(f: Pick<FaturaResumo, 'status' | 'vencida'>): { rotulo: string; tom: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (f.status === 'PAGA') return { rotulo: 'Paga', tom: 'success' };
  if (f.status === 'CANCELADA') return { rotulo: 'Cancelada', tom: 'neutral' };
  return f.vencida ? { rotulo: 'Vencida', tom: 'danger' } : { rotulo: 'Em aberto', tom: 'warning' };
}

/** Hoje em AAAA-MM-DD (data local). */
export function hoje(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}
