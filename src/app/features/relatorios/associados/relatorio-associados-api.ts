/**
 * Relatório de associados por filtros (RelatorioAssociadosController, PR #8 do back-novo).
 *
 *   GET relatorios/associados/opcoes
 *   GET relatorios/associados?{filtros}&pagina=&tamanho=     → linhas + total + contagens
 *   GET relatorios/associados/exportar?{filtros}&formato=csv|xls&colunas=…   → arquivo
 *
 * Permissão RELATORIO_ASSOCIADOS. Listas repetem o parâmetro (status=ATIVO&status=DESLIGADO).
 * Os filtros também ficam na URL da tela (mesmos nomes), para recarregar e compartilhar o relatório.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { Quantidade } from '../../../shared/components/charts/quantidade';
import { formatCpf } from '../../../shared/utils/cpf';
import { formatTelefone } from '../../../shared/utils/telefone';
import { isRecord, readNumber, readString } from '../../../shared/utils/json-read';

export const RELATORIO_ASSOCIADOS_API = {
  opcoes: '/relatorios/associados/opcoes',
  consultar: '/relatorios/associados',
  exportar: '/relatorios/associados/exportar',
} as const;

// --- Filtros ---------------------------------------------------------------------------

export type ComSem = '' | 'COM' | 'SEM';

export interface FiltroRelatorio {
  readonly texto: string;
  readonly status: readonly string[];
  readonly tiposVinculo: readonly number[];
  readonly instituicoes: readonly number[];
  readonly unidades: readonly number[];
  readonly graduacoes: readonly number[];
  readonly quadros: readonly number[];
  readonly tiposSocio: readonly number[];
  readonly formasPagamento: readonly number[];
  readonly empresas: readonly number[];
  readonly convenios: readonly number[];
  readonly sexos: readonly number[];
  readonly estadosCivis: readonly number[];
  readonly estados: readonly number[];
  readonly cidade: string;
  readonly bairro: string;
  readonly adesaoDe: string;
  readonly adesaoAte: string;
  readonly desligamentoDe: string;
  readonly desligamentoAte: string;
  readonly idadeMin: number | null;
  readonly idadeMax: number | null;
  readonly aniversarioMes: number | null;
  readonly dependentes: ComSem;
  readonly restricao: ComSem;
}

export const FILTRO_VAZIO: FiltroRelatorio = {
  texto: '', status: [], tiposVinculo: [], instituicoes: [], unidades: [], graduacoes: [], quadros: [], tiposSocio: [],
  formasPagamento: [], empresas: [], convenios: [], sexos: [], estadosCivis: [], estados: [], cidade: '', bairro: '',
  adesaoDe: '', adesaoAte: '', desligamentoDe: '', desligamentoAte: '', idadeMin: null, idadeMax: null,
  aniversarioMes: null, dependentes: '', restricao: '',
};

export const LISTAS_DE_ID = [
  'tiposVinculo', 'instituicoes', 'unidades', 'graduacoes', 'quadros', 'tiposSocio', 'formasPagamento', 'empresas',
  'convenios', 'sexos', 'estadosCivis', 'estados',
] as const satisfies readonly (keyof FiltroRelatorio)[];
const TEXTOS = ['texto', 'cidade', 'bairro'] as const;
const DATAS = ['adesaoDe', 'adesaoAte', 'desligamentoDe', 'desligamentoAte'] as const;

/** Leitor de parâmetros (ParamMap do Angular ou equivalente). */
export interface LeitorParams {
  get(nome: string): string | null;
  getAll(nome: string): string[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function inteiro(v: string | null, min: number, max: number): number | null {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** URL → filtro (ignora valores inválidos). */
export function filtroDaUrl(p: LeitorParams): FiltroRelatorio {
  const ids = (k: string) =>
    [...new Set(p.getAll(k).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
  const comSem = (v: string | null): ComSem => (v === 'COM' || v === 'SEM' ? v : '');
  const f: Record<string, unknown> = { ...FILTRO_VAZIO };
  for (const k of LISTAS_DE_ID) f[k] = ids(k);
  for (const k of TEXTOS) f[k] = (p.get(k) ?? '').trim();
  for (const k of DATAS) {
    const v = p.get(k) ?? '';
    f[k] = ISO.test(v) ? v : '';
  }
  f['status'] = [...new Set(p.getAll('status').map((s) => s.trim().toUpperCase()).filter((s) => s !== ''))];
  f['idadeMin'] = inteiro(p.get('idadeMin'), 0, 130);
  f['idadeMax'] = inteiro(p.get('idadeMax'), 0, 130);
  f['aniversarioMes'] = inteiro(p.get('aniversarioMes'), 1, 12);
  f['dependentes'] = comSem(p.get('dependentes'));
  f['restricao'] = comSem(p.get('restricao'));
  return f as unknown as FiltroRelatorio;
}

/** Filtro → pares [nome, valor] só com o que está preenchido (para a URL e para a API). */
export function paresDoFiltro(f: FiltroRelatorio): [string, string][] {
  const out: [string, string][] = [];
  for (const k of TEXTOS) if (f[k].trim()) out.push([k, f[k].trim()]);
  for (const s of f.status) out.push(['status', s]);
  for (const k of LISTAS_DE_ID) for (const id of f[k]) out.push([k, String(id)]);
  for (const k of DATAS) if (ISO.test(f[k])) out.push([k, f[k]]);
  if (f.idadeMin !== null) out.push(['idadeMin', String(f.idadeMin)]);
  if (f.idadeMax !== null) out.push(['idadeMax', String(f.idadeMax)]);
  if (f.aniversarioMes !== null) out.push(['aniversarioMes', String(f.aniversarioMes)]);
  if (f.dependentes) out.push(['dependentes', f.dependentes]);
  if (f.restricao) out.push(['restricao', f.restricao]);
  return out;
}

/** Query params do Router (listas viram arrays; vazios ficam de fora). */
export function queryDoFiltro(f: FiltroRelatorio): Record<string, string | string[]> {
  const q: Record<string, string | string[]> = {};
  for (const [k, v] of paresDoFiltro(f)) {
    const atual = q[k];
    if (atual === undefined) q[k] = v;
    else q[k] = Array.isArray(atual) ? [...atual, v] : [atual, v];
  }
  return q;
}

export function paramsDaApi(f: FiltroRelatorio, extra: Record<string, string | number | readonly string[]> = {}): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of paresDoFiltro(f)) p = p.append(k, v);
  for (const [k, v] of Object.entries(extra)) {
    if (Array.isArray(v)) for (const x of v) p = p.append(k, x);
    else p = p.set(k, String(v));
  }
  return p;
}

export function contarFiltros(f: FiltroRelatorio): number {
  return new Set(paresDoFiltro(f).map(([k]) => k)).size;
}

/** Problemas do filtro que o back recusaria (mostrados antes de consultar). */
export function errosDoFiltro(f: FiltroRelatorio): string[] {
  const e: string[] = [];
  if (f.adesaoDe && f.adesaoAte && f.adesaoAte < f.adesaoDe) e.push('Adesão: a data final é anterior à inicial.');
  if (f.desligamentoDe && f.desligamentoAte && f.desligamentoAte < f.desligamentoDe) e.push('Desligamento: a data final é anterior à inicial.');
  if (f.idadeMin !== null && f.idadeMax !== null && f.idadeMax < f.idadeMin) e.push('Idade: a máxima é menor que a mínima.');
  return e;
}

// --- Opções ----------------------------------------------------------------------------

export interface OpcaoRel {
  readonly id: number;
  readonly nome: string;
  readonly pai: number | null;
}

export interface OpcoesRelatorio {
  readonly status: readonly string[];
  readonly tiposVinculo: readonly OpcaoRel[];
  readonly instituicoes: readonly OpcaoRel[];
  readonly unidades: readonly OpcaoRel[];
  readonly graduacoes: readonly OpcaoRel[];
  readonly quadros: readonly OpcaoRel[];
  readonly tiposSocio: readonly OpcaoRel[];
  readonly formasPagamento: readonly OpcaoRel[];
  readonly empresas: readonly OpcaoRel[];
  readonly convenios: readonly OpcaoRel[];
  readonly sexos: readonly OpcaoRel[];
  readonly estadosCivis: readonly OpcaoRel[];
  readonly estados: readonly OpcaoRel[];
}

function opcoes(raw: unknown): OpcaoRel[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).flatMap((r) => {
    const id = readNumber(r, ['id']);
    const nome = readString(r, ['nome']);
    return id === null || !nome ? [] : [{ id, nome, pai: readNumber(r, ['pai']) }];
  });
}

export function toOpcoes(body: unknown): OpcoesRelatorio {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return {
    status: Array.isArray(body['status']) ? body['status'].filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [],
    tiposVinculo: opcoes(body['tiposVinculo']),
    instituicoes: opcoes(body['instituicoes']),
    unidades: opcoes(body['unidades']),
    graduacoes: opcoes(body['graduacoes']),
    quadros: opcoes(body['quadros']),
    tiposSocio: opcoes(body['tiposSocio']),
    formasPagamento: opcoes(body['formasPagamento']),
    empresas: opcoes(body['empresas']),
    convenios: opcoes(body['convenios']),
    sexos: opcoes(body['sexos']),
    estadosCivis: opcoes(body['estadosCivis']),
    estados: opcoes(body['estados']),
  };
}

/** Opções filhas que pertencem a algum dos pais escolhidos (sem pais escolhidos: todas). */
export function filhasDe(itens: readonly OpcaoRel[], pais: readonly number[]): readonly OpcaoRel[] {
  if (pais.length === 0) return itens;
  const s = new Set(pais);
  return itens.filter((i) => i.pai !== null && s.has(i.pai));
}

// --- Resultado -------------------------------------------------------------------------

export interface LinhaRelatorio {
  readonly idAssociado: number;
  readonly idPessoa: number | null;
  readonly matricula: string | null;
  readonly nome: string;
  readonly cpf: string | null;
  readonly nascimento: string | null;
  readonly idade: number | null;
  readonly sexo: string | null;
  readonly estadoCivil: string | null;
  readonly email: string | null;
  readonly telefone: string | null;
  readonly status: string | null;
  readonly vinculo: string | null;
  readonly instituicao: string | null;
  readonly unidade: string | null;
  readonly graduacao: string | null;
  readonly quadro: string | null;
  readonly tipoSocio: string | null;
  readonly formaPagamento: string | null;
  readonly empresa: string | null;
  readonly primeiraAdesao: string | null;
  readonly ultimaAdesao: string | null;
  readonly dataDesligamento: string | null;
  readonly dataIncorporacao: string | null;
  readonly cep: string | null;
  readonly logradouro: string | null;
  readonly numero: string | null;
  readonly complemento: string | null;
  readonly bairro: string | null;
  readonly cidade: string | null;
  readonly uf: string | null;
  readonly dependentes: number;
  readonly restricao: string | null;
}

export interface ResultadoRelatorio {
  readonly linhas: readonly LinhaRelatorio[];
  readonly total: number;
  readonly pagina: number;
  readonly tamanho: number;
  readonly porStatus: readonly Quantidade[];
  readonly agrupadoPor: string | null;
  readonly grupos: readonly Quantidade[];
}

const DIA = /^\d{4}-\d{2}-\d{2}/;
const dia = (r: Record<string, unknown>, k: string) => {
  const v = readString(r, [k]);
  return v && DIA.test(v) ? v.slice(0, 10) : null;
};

function grupos(raw: unknown): Quantidade[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).map((r) => ({ nome: readString(r, ['nome']), total: readNumber(r, ['qtd']) ?? 0 }));
}

export function toResultado(body: unknown): ResultadoRelatorio {
  if (!isRecord(body) || !Array.isArray(body['linhas'])) throw new UnexpectedResponseError();
  const s = (r: Record<string, unknown>, k: string) => readString(r, [k]);
  const linhas = body['linhas'].filter(isRecord).flatMap((r): LinhaRelatorio[] => {
    const idAssociado = readNumber(r, ['idAssociado']);
    const nome = readString(r, ['nome']);
    if (idAssociado === null || !nome) return [];
    return [{
      idAssociado, idPessoa: readNumber(r, ['idPessoa']), matricula: s(r, 'matricula'), nome, cpf: s(r, 'cpf'),
      nascimento: dia(r, 'nascimento'), idade: readNumber(r, ['idade']), sexo: s(r, 'sexo'), estadoCivil: s(r, 'estadoCivil'),
      email: s(r, 'email'), telefone: s(r, 'telefone'), status: s(r, 'status'), vinculo: s(r, 'vinculo'),
      instituicao: s(r, 'instituicao'), unidade: s(r, 'unidade'), graduacao: s(r, 'graduacao'), quadro: s(r, 'quadro'),
      tipoSocio: s(r, 'tipoSocio'), formaPagamento: s(r, 'formaPagamento'), empresa: s(r, 'empresa'),
      primeiraAdesao: dia(r, 'primeiraAdesao'), ultimaAdesao: dia(r, 'ultimaAdesao'), dataDesligamento: dia(r, 'dataDesligamento'),
      dataIncorporacao: dia(r, 'dataIncorporacao'), cep: s(r, 'cep'), logradouro: s(r, 'logradouro'), numero: s(r, 'numero'),
      complemento: s(r, 'complemento'), bairro: s(r, 'bairro'), cidade: s(r, 'cidade'), uf: s(r, 'uf'),
      dependentes: readNumber(r, ['dependentes']) ?? 0, restricao: s(r, 'restricao'),
    }];
  });
  return {
    linhas,
    total: readNumber(body, ['total']) ?? linhas.length,
    pagina: readNumber(body, ['pagina']) ?? 0,
    tamanho: readNumber(body, ['tamanho']) ?? linhas.length,
    porStatus: grupos(body['porStatus']),
    agrupadoPor: readString(body, ['agrupadoPor']),
    grupos: grupos(body['grupos']),
  };
}

// --- Colunas, ordenação e agrupamento ---------------------------------------------------

export function dataBr(iso: string | null): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
}

function cep(v: string | null): string {
  const d = (v ?? '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : (v ?? '');
}

export function endereco(l: Pick<LinhaRelatorio, 'logradouro' | 'numero' | 'complemento'>): string {
  return [l.logradouro, l.numero, l.complemento].map((x) => x?.trim()).filter((x) => !!x).join(', ');
}

export interface ColunaRelatorio {
  readonly key: string;
  readonly titulo: string;
  readonly padrao: boolean;
  readonly numero?: boolean;
  readonly valor: (l: LinhaRelatorio) => string;
}

/** Mesmas chaves das colunas de exportação do back. */
export const COLUNAS: readonly ColunaRelatorio[] = [
  { key: 'matricula', titulo: 'Matrícula', padrao: true, valor: (l) => l.matricula ?? '' },
  { key: 'nome', titulo: 'Nome', padrao: true, valor: (l) => l.nome },
  { key: 'cpf', titulo: 'CPF', padrao: true, valor: (l) => (l.cpf ? formatCpf(l.cpf) : '') },
  { key: 'nascimento', titulo: 'Nascimento', padrao: false, valor: (l) => dataBr(l.nascimento) },
  { key: 'idade', titulo: 'Idade', padrao: false, numero: true, valor: (l) => (l.idade === null ? '' : String(l.idade)) },
  { key: 'sexo', titulo: 'Sexo', padrao: false, valor: (l) => l.sexo ?? '' },
  { key: 'estadoCivil', titulo: 'Estado civil', padrao: false, valor: (l) => l.estadoCivil ?? '' },
  { key: 'telefone', titulo: 'Telefone', padrao: true, valor: (l) => (l.telefone ? formatTelefone(l.telefone) : '') },
  { key: 'email', titulo: 'E-mail', padrao: false, valor: (l) => l.email ?? '' },
  { key: 'status', titulo: 'Situação', padrao: true, valor: (l) => l.status ?? '' },
  { key: 'vinculo', titulo: 'Vínculo', padrao: true, valor: (l) => l.vinculo ?? '' },
  { key: 'instituicao', titulo: 'Instituição', padrao: false, valor: (l) => l.instituicao ?? '' },
  { key: 'unidade', titulo: 'Unidade', padrao: true, valor: (l) => l.unidade ?? '' },
  { key: 'graduacao', titulo: 'Graduação', padrao: false, valor: (l) => l.graduacao ?? '' },
  { key: 'quadro', titulo: 'Quadro', padrao: false, valor: (l) => l.quadro ?? '' },
  { key: 'tipoSocio', titulo: 'Tipo de sócio', padrao: false, valor: (l) => l.tipoSocio ?? '' },
  { key: 'formaPagamento', titulo: 'Forma de pagamento', padrao: false, valor: (l) => l.formaPagamento ?? '' },
  { key: 'empresa', titulo: 'Empresa conveniada', padrao: false, valor: (l) => l.empresa ?? '' },
  { key: 'primeiraAdesao', titulo: 'Primeira adesão', padrao: false, valor: (l) => dataBr(l.primeiraAdesao) },
  { key: 'ultimaAdesao', titulo: 'Adesão', padrao: true, valor: (l) => dataBr(l.ultimaAdesao) },
  { key: 'dataDesligamento', titulo: 'Desligamento', padrao: false, valor: (l) => dataBr(l.dataDesligamento) },
  { key: 'dataIncorporacao', titulo: 'Incorporação', padrao: false, valor: (l) => dataBr(l.dataIncorporacao) },
  { key: 'endereco', titulo: 'Endereço', padrao: false, valor: (l) => endereco(l) },
  { key: 'bairro', titulo: 'Bairro', padrao: false, valor: (l) => l.bairro ?? '' },
  { key: 'cidade', titulo: 'Cidade', padrao: false, valor: (l) => l.cidade ?? '' },
  { key: 'uf', titulo: 'UF', padrao: false, valor: (l) => l.uf ?? '' },
  { key: 'cep', titulo: 'CEP', padrao: false, valor: (l) => cep(l.cep) },
  { key: 'dependentes', titulo: 'Dependentes', padrao: false, numero: true, valor: (l) => String(l.dependentes) },
  { key: 'restricao', titulo: 'Restrição', padrao: false, valor: (l) => l.restricao ?? '' },
];

export const COLUNAS_PADRAO = COLUNAS.filter((c) => c.padrao).map((c) => c.key);

/** Mantém só chaves conhecidas, na ordem de COLUNAS; vazio = padrão. */
export function colunasValidas(keys: readonly string[] | null | undefined): string[] {
  const s = new Set(keys ?? []);
  const v = COLUNAS.filter((c) => s.has(c.key)).map((c) => c.key);
  return v.length ? v : [...COLUNAS_PADRAO];
}

export const ORDENACOES = [
  { key: 'nome', nome: 'Nome' },
  { key: 'matricula', nome: 'Matrícula' },
  { key: 'adesao', nome: 'Adesão mais recente' },
  { key: 'unidade', nome: 'Unidade' },
  { key: 'cidade', nome: 'Cidade' },
] as const;

export const AGRUPAMENTOS = [
  { key: 'status', nome: 'Situação' },
  { key: 'vinculo', nome: 'Vínculo' },
  { key: 'instituicao', nome: 'Instituição' },
  { key: 'unidade', nome: 'Unidade' },
  { key: 'graduacao', nome: 'Graduação' },
  { key: 'quadro', nome: 'Quadro' },
  { key: 'tipoSocio', nome: 'Tipo de sócio' },
  { key: 'formaPagamento', nome: 'Forma de pagamento' },
  { key: 'empresa', nome: 'Empresa conveniada' },
  { key: 'sexo', nome: 'Sexo' },
  { key: 'estadoCivil', nome: 'Estado civil' },
  { key: 'faixaEtaria', nome: 'Faixa etária' },
  { key: 'anoAdesao', nome: 'Ano de adesão' },
  { key: 'cidade', nome: 'Cidade' },
  { key: 'bairro', nome: 'Bairro' },
  { key: 'uf', nome: 'UF' },
] as const;

export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Resumo legível dos filtros aplicados (para a tela e para a impressão). */
export function descreverFiltros(f: FiltroRelatorio, o: OpcoesRelatorio | null): string[] {
  const nomes = (lista: readonly OpcaoRel[] | undefined, ids: readonly number[]) => {
    const m = new Map((lista ?? []).map((x) => [x.id, x.nome]));
    return ids.map((id) => m.get(id) ?? `#${id}`).join(', ');
  };
  const periodo = (de: string, ate: string) =>
    de && ate ? `${dataBr(de)} a ${dataBr(ate)}` : de ? `a partir de ${dataBr(de)}` : `até ${dataBr(ate)}`;
  const out: string[] = [];
  if (f.texto.trim()) out.push(`Busca: "${f.texto.trim()}"`);
  if (f.status.length) out.push(`Situação: ${f.status.join(', ')}`);
  const listas: [keyof OpcoesRelatorio & (typeof LISTAS_DE_ID)[number], string][] = [
    ['tiposVinculo', 'Vínculo'], ['instituicoes', 'Instituição'], ['unidades', 'Unidade'], ['graduacoes', 'Graduação'],
    ['quadros', 'Quadro'], ['tiposSocio', 'Tipo de sócio'], ['formasPagamento', 'Forma de pagamento'],
    ['empresas', 'Empresa conveniada'], ['convenios', 'Convênio ativo'], ['sexos', 'Sexo'], ['estadosCivis', 'Estado civil'],
    ['estados', 'UF'],
  ];
  for (const [k, rotulo] of listas) if (f[k].length) out.push(`${rotulo}: ${nomes(o?.[k], f[k])}`);
  if (f.cidade.trim()) out.push(`Cidade contém "${f.cidade.trim()}"`);
  if (f.bairro.trim()) out.push(`Bairro contém "${f.bairro.trim()}"`);
  if (f.adesaoDe || f.adesaoAte) out.push(`Adesão: ${periodo(f.adesaoDe, f.adesaoAte)}`);
  if (f.desligamentoDe || f.desligamentoAte) out.push(`Desligamento: ${periodo(f.desligamentoDe, f.desligamentoAte)}`);
  if (f.idadeMin !== null && f.idadeMax !== null) out.push(`Idade: ${f.idadeMin} a ${f.idadeMax} anos`);
  else if (f.idadeMin !== null) out.push(`Idade: ${f.idadeMin} anos ou mais`);
  else if (f.idadeMax !== null) out.push(`Idade: até ${f.idadeMax} anos`);
  if (f.aniversarioMes !== null) out.push(`Aniversariantes de ${MESES[f.aniversarioMes - 1].toLowerCase()}`);
  if (f.dependentes) out.push(f.dependentes === 'COM' ? 'Com dependentes' : 'Sem dependentes');
  if (f.restricao) out.push(f.restricao === 'COM' ? 'Com restrição' : 'Sem restrição');
  return out;
}

/** Nome do arquivo no cabeçalho Content-Disposition (filename="x.csv"). */
export function nomeDoArquivo(cd: string | null): string | null {
  const m = cd?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

// --- Impressão -------------------------------------------------------------------------

export function escaparHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Página HTML completa para imprimir/salvar em PDF (aberta em outra janela). */
export function htmlImpressao(opts: {
  titulo: string;
  empresa: string | null;
  filtros: readonly string[];
  colunas: readonly ColunaRelatorio[];
  linhas: readonly LinhaRelatorio[];
  total: number;
  geradoEm: Date;
}): string {
  const e = escaparHtml;
  const quando = opts.geradoEm.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const cab = opts.colunas.map((c) => `<th${c.numero ? ' class="n"' : ''}>${e(c.titulo)}</th>`).join('');
  const corpo = opts.linhas
    .map((l) => `<tr>${opts.colunas.map((c) => `<td${c.numero ? ' class="n"' : ''}>${e(c.valor(l))}</td>`).join('')}</tr>`)
    .join('');
  const parcial = opts.linhas.length < opts.total ? ` (impressos ${opts.linhas.length.toLocaleString('pt-BR')})` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${e(opts.titulo)}</title>
<style>
@page { size: A4 ${opts.colunas.length > 6 ? 'landscape' : 'portrait'}; margin: 12mm; }
* { box-sizing: border-box; }
body { font: 10px/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #111; margin: 0; }
header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 8px; }
h1 { font-size: 15px; margin: 0; } .emp { font-size: 11px; font-weight: 600; } .meta { text-align: right; color: #444; }
.filtros { margin: 0 0 8px; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 4px 12px; color: #333; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; }
th { text-align: left; font-weight: 700; border-bottom: 1px solid #111; padding: 3px 4px; }
td { border-bottom: 1px solid #ddd; padding: 3px 4px; vertical-align: top; } tr { page-break-inside: avoid; }
.n { text-align: right; font-variant-numeric: tabular-nums; }
footer { margin-top: 8px; color: #444; }
</style></head><body>
<header><div>${opts.empresa ? `<div class="emp">${e(opts.empresa)}</div>` : ''}<h1>${e(opts.titulo)}</h1></div>
<div class="meta">Gerado em ${e(quando)}<br>${opts.total.toLocaleString('pt-BR')} registro(s)${e(parcial)}</div></header>
${opts.filtros.length ? `<ul class="filtros">${opts.filtros.map((f) => `<li>${e(f)}</li>`).join('')}</ul>` : '<p class="filtros">Sem filtros: todos os registros.</p>'}
<table><thead><tr>${cab}</tr></thead><tbody>${corpo}</tbody></table>
<footer>Total: ${opts.total.toLocaleString('pt-BR')}</footer>
</body></html>`;
}
