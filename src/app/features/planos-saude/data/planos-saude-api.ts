/**
 * Planos de saúde conveniados (PlanosSaudeAdminController, back-novo).
 *
 * cobranca: DESCONTO = a associação desconta do associado no lançamento mensal e paga o boleto cheio
 *           DIRETO   = só convênio: o associado paga direto à operadora ou administradora
 * Valores por faixa etária (idade de hoje para o valor atual; idade no 1º dia do mês na conferência).
 * PLANOS_SAUDE_VER / PLANOS_SAUDE_GERENCIAR.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { TERMOS } from '../../../core/config/terminologia';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';
import { mascaraCnpj, soDigitos } from '../../conveniadas/data/conveniadas-api';

export const PLANOS_API = {
  planos: '/planos-saude',
  plano: (id: number) => `/planos-saude/${id}`,
  situacao: (id: number) => `/planos-saude/${id}/situacao`,
  produtos: (id: number) => `/planos-saude/${id}/produtos`,
  produto: (idProduto: number) => `/planos-saude/produtos/${idProduto}`,
  reajuste: (idProduto: number) => `/planos-saude/produtos/${idProduto}/reajuste`,
  vidas: (id: number) => `/planos-saude/${id}/vidas`,
  pessoas: '/planos-saude/pessoas',
  aderir: '/planos-saude/vidas',
  exclusao: (idVida: number) => `/planos-saude/vidas/${idVida}/exclusao`,
  reativar: (idVida: number) => `/planos-saude/vidas/${idVida}/reativar`,
  trocarProduto: (idVida: number) => `/planos-saude/vidas/${idVida}/produto`,
  carteira: (idVida: number) => `/planos-saude/vidas/${idVida}/carteira`,
  doAssociado: (idAssociado: number) => `/planos-saude/associado/${idAssociado}`,
  porPessoa: (idPessoa: number) => `/planos-saude/pessoa/${idPessoa}`,
  conferencia: (id: number) => `/planos-saude/${id}/conferencia`,
  conferenciaArquivo: (id: number) => `/planos-saude/${id}/conferencia/arquivo`,
  contaPagar: (id: number) => `/planos-saude/${id}/conta-pagar`,
} as const;

export type Cobranca = 'DESCONTO' | 'DIRETO';
export type TipoEmpresa = 'OPERADORA' | 'ADMINISTRADORA';

export const COBRANCAS: readonly { key: Cobranca; nome: string; descricao: string }[] = [
  { key: 'DESCONTO', nome: 'Desconto pela associação', descricao: `A associação desconta do ${TERMOS.membroMin} no lançamento mensal e paga o boleto cheio ao plano.` },
  { key: 'DIRETO', nome: 'Pagamento direto ao plano', descricao: `Só convênio: o ${TERMOS.membroMin} paga direto à operadora ou administradora; a associação não cobra nada.` },
];

export const ACOMODACOES = ['ENFERMARIA', 'APARTAMENTO', 'NÃO SE APLICA'] as const;
export const ABRANGENCIAS = ['MUNICIPAL', 'GRUPO DE MUNICÍPIOS', 'ESTADUAL', 'GRUPO DE ESTADOS', 'NACIONAL'] as const;
export const COBERTURAS = [
  'AMBULATORIAL',
  'HOSPITALAR COM OBSTETRÍCIA',
  'HOSPITALAR SEM OBSTETRÍCIA',
  'AMBULATORIAL + HOSPITALAR COM OBSTETRÍCIA',
  'AMBULATORIAL + HOSPITALAR SEM OBSTETRÍCIA',
  'REFERÊNCIA',
  'ODONTOLÓGICO',
] as const;

/** As 10 faixas etárias da ANS (RN 63/2003), para começar a tabela de um produto. */
export const FAIXAS_ANS: readonly { idadeMinima: number; idadeMaxima: number }[] = [
  { idadeMinima: 0, idadeMaxima: 18 },
  { idadeMinima: 19, idadeMaxima: 23 },
  { idadeMinima: 24, idadeMaxima: 28 },
  { idadeMinima: 29, idadeMaxima: 33 },
  { idadeMinima: 34, idadeMaxima: 38 },
  { idadeMinima: 39, idadeMaxima: 43 },
  { idadeMinima: 44, idadeMaxima: 48 },
  { idadeMinima: 49, idadeMaxima: 53 },
  { idadeMinima: 54, idadeMaxima: 58 },
  { idadeMinima: 59, idadeMaxima: 130 },
];

const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);
const num = (r: JsonRecord, k: string): number => readNumber(r, [k]) ?? 0;

function registro(b: unknown): JsonRecord {
  if (!isRecord(b)) throw new UnexpectedResponseError();
  return b;
}

function id(r: JsonRecord, k = 'id'): number {
  const v = readNumber(r, [k]);
  if (v === null) throw new UnexpectedResponseError();
  return v;
}

export interface Pagina<T> {
  readonly itens: readonly T[];
  readonly total: number;
}

function pagina<T>(b: unknown, f: (r: unknown) => T): Pagina<T> {
  const r = registro(b);
  if (!Array.isArray(r['itens'])) throw new UnexpectedResponseError();
  return { itens: r['itens'].map(f), total: readNumber(r, ['total']) ?? 0 };
}

const cobranca = (r: JsonRecord): Cobranca => (txt(r, 'cobranca') === 'DESCONTO' ? 'DESCONTO' : 'DIRETO');
const tipoEmpresa = (r: JsonRecord): TipoEmpresa => (txt(r, 'tipoEmpresa') === 'ADMINISTRADORA' ? 'ADMINISTRADORA' : 'OPERADORA');

// --- Planos -------------------------------------------------------------------------------

export interface PlanoResumo {
  readonly id: number;
  readonly nome: string;
  readonly nomeFantasia: string | null;
  readonly cnpj: string | null;
  readonly ans: string | null;
  readonly tipoEmpresa: TipoEmpresa;
  readonly cobranca: Cobranca;
  readonly ativo: boolean;
  readonly produtos: number;
  readonly vidas: number;
  readonly valorMensal: number;
}

export function toPlanoResumo(b: unknown): PlanoResumo {
  const r = registro(b);
  return {
    id: id(r),
    nome: txt(r, 'nome') ?? '—',
    nomeFantasia: txt(r, 'nomeFantasia'),
    cnpj: txt(r, 'cnpj'),
    ans: txt(r, 'ans'),
    tipoEmpresa: tipoEmpresa(r),
    cobranca: cobranca(r),
    ativo: r['ativo'] !== false,
    produtos: num(r, 'produtos'),
    vidas: num(r, 'vidas'),
    valorMensal: num(r, 'valorMensal'),
  };
}

export const toPaginaPlanos = (b: unknown): Pagina<PlanoResumo> => pagina(b, toPlanoResumo);

export interface Faixa {
  readonly id: number | null;
  readonly idadeMinima: number;
  readonly idadeMaxima: number;
  readonly valor: number;
}

export interface Produto {
  readonly id: number;
  readonly nome: string;
  readonly registroAns: string | null;
  readonly acomodacao: string | null;
  readonly cobertura: string | null;
  readonly abrangencia: string | null;
  readonly coparticipacao: boolean;
  readonly ativo: boolean;
  readonly vidas: number;
  readonly faixas: readonly Faixa[];
}

export interface Plano extends PlanoResumo {
  readonly nomeContato: string | null;
  readonly telefone: string | null;
  readonly email: string | null;
  readonly site: string | null;
  readonly diaVencimento: number | null;
  readonly observacao: string | null;
  readonly produtosLista: readonly Produto[];
}

function toProduto(b: unknown): Produto {
  const r = registro(b);
  const faixas = Array.isArray(r['faixas']) ? r['faixas'] : [];
  return {
    id: id(r),
    nome: txt(r, 'nome') ?? '—',
    registroAns: txt(r, 'registroAns'),
    acomodacao: txt(r, 'acomodacao'),
    cobertura: txt(r, 'cobertura'),
    abrangencia: txt(r, 'abrangencia'),
    coparticipacao: r['coparticipacao'] === true,
    ativo: r['ativo'] !== false,
    vidas: num(r, 'vidas'),
    faixas: faixas.map((f) => {
      const x = registro(f);
      return { id: readNumber(x, ['id']), idadeMinima: num(x, 'idadeMinima'), idadeMaxima: num(x, 'idadeMaxima'), valor: num(x, 'valor') };
    }),
  };
}

export function toPlano(b: unknown): Plano {
  const r = registro(b);
  const produtos = Array.isArray(r['produtos']) ? r['produtos'].map(toProduto) : [];
  return {
    ...toPlanoResumo({ ...r, produtos: produtos.length }),
    nomeContato: txt(r, 'nomeContato'),
    telefone: txt(r, 'telefone'),
    email: txt(r, 'email'),
    site: txt(r, 'site'),
    diaVencimento: readNumber(r, ['diaVencimento']),
    observacao: txt(r, 'observacao'),
    produtosLista: produtos,
  };
}

export interface PlanoFormValor {
  nome: string;
  nomeFantasia: string;
  cnpj: string;
  ans: string;
  tipoEmpresa: TipoEmpresa;
  cobranca: Cobranca | null;
  nomeContato: string;
  telefone: string;
  email: string;
  site: string;
  diaVencimento: number | null;
  observacao: string;
}

export function valorPlanoForm(p: Plano | null): PlanoFormValor {
  return {
    nome: p?.nome ?? '',
    nomeFantasia: p?.nomeFantasia ?? '',
    cnpj: p?.cnpj ? mascaraCnpj(p.cnpj) : '',
    ans: p?.ans ?? '',
    tipoEmpresa: p?.tipoEmpresa ?? 'OPERADORA',
    cobranca: p?.cobranca ?? null,
    nomeContato: p?.nomeContato ?? '',
    telefone: p?.telefone ?? '',
    email: p?.email ?? '',
    site: p?.site ?? '',
    diaVencimento: p?.diaVencimento ?? 10,
    observacao: p?.observacao ?? '',
  };
}

/** Corpo do POST/PUT do plano: maiúsculas, documentos só dígitos, nunca leva id. */
export function corpoPlano(v: PlanoFormValor): Record<string, unknown> {
  const t = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase() || null;
  return {
    nome: t(v.nome),
    nomeFantasia: t(v.nomeFantasia),
    cnpj: soDigitos(v.cnpj) || null,
    ans: soDigitos(v.ans) || null,
    tipoEmpresa: v.tipoEmpresa,
    cobranca: v.cobranca,
    nomeContato: t(v.nomeContato),
    telefone: soDigitos(v.telefone) || null,
    email: v.email.trim().toLowerCase() || null,
    site: v.site.trim() || null,
    diaVencimento: v.cobranca === 'DESCONTO' ? v.diaVencimento : null,
    observacao: v.observacao.trim() || null,
  };
}

export function paramsPlanos(f: { filtro: string; cobranca: string; situacao: string }, pagina: number, tamanho: number): HttpParams {
  let p = new HttpParams().set('pagina', pagina).set('tamanho', tamanho);
  if (f.filtro.trim()) p = p.set('filtro', f.filtro.trim());
  if (f.cobranca) p = p.set('cobranca', f.cobranca);
  if (f.situacao) p = p.set('situacao', f.situacao);
  return p;
}

export function nomePlano(p: { nomeFantasia: string | null; nome: string }): string {
  return p.nomeFantasia?.trim() || p.nome;
}

export function rotuloCobranca(c: Cobranca): string {
  return c === 'DESCONTO' ? 'Desconto pela associação' : 'Pago direto ao plano';
}

// --- Produto e faixas ---------------------------------------------------------------------

export interface FaixaEditavel {
  idadeMinima: number | null;
  idadeMaxima: number | null;
  valor: number | null;
}

/** Problemas da tabela de faixas (vazia, incompleta, invertida ou sobreposta); [] = ok. */
export function problemasFaixas(faixas: readonly FaixaEditavel[]): string[] {
  const out: string[] = [];
  if (faixas.length === 0) return ['Informe ao menos uma faixa etária.'];
  faixas.forEach((f, i) => {
    if (f.idadeMinima === null || f.idadeMaxima === null || f.valor === null) out.push(`Linha ${i + 1}: preencha idade inicial, final e valor.`);
    else if (f.idadeMinima < 0 || f.idadeMaxima > 130 || f.idadeMinima > f.idadeMaxima) out.push(`Linha ${i + 1}: faixa ${f.idadeMinima}–${f.idadeMaxima} inválida.`);
    else if (f.valor < 0) out.push(`Linha ${i + 1}: valor negativo.`);
  });
  if (out.length) return out;
  const ord = [...faixas].sort((a, b) => (a.idadeMinima ?? 0) - (b.idadeMinima ?? 0));
  for (let i = 1; i < ord.length; i++) {
    if ((ord[i].idadeMinima ?? 0) <= (ord[i - 1].idadeMaxima ?? 0)) {
      out.push(`As faixas ${ord[i - 1].idadeMinima}–${ord[i - 1].idadeMaxima} e ${ord[i].idadeMinima}–${ord[i].idadeMaxima} se sobrepõem.`);
    }
  }
  return out;
}

/** Idades de 0 a 130 que não caem em nenhuma faixa (ex.: "34–38"); [] = tabela completa. */
export function lacunasFaixas(faixas: readonly FaixaEditavel[]): string[] {
  const ok = faixas.filter((f) => f.idadeMinima !== null && f.idadeMaxima !== null).sort((a, b) => a.idadeMinima! - b.idadeMinima!);
  const out: string[] = [];
  let proxima = 0;
  for (const f of ok) {
    if (f.idadeMinima! > proxima) out.push(`${proxima}–${f.idadeMinima! - 1}`);
    proxima = Math.max(proxima, f.idadeMaxima! + 1);
  }
  if (ok.length && proxima <= 100) out.push(`${proxima} ou mais`);
  return out;
}

export interface ProdutoFormValor {
  nome: string;
  registroAns: string;
  acomodacao: string;
  cobertura: string;
  abrangencia: string;
  coparticipacao: boolean;
  ativo: boolean;
  faixas: FaixaEditavel[];
}

export function valorProdutoForm(p: Produto | null): ProdutoFormValor {
  return {
    nome: p?.nome ?? '',
    registroAns: p?.registroAns ?? '',
    acomodacao: p?.acomodacao ?? '',
    cobertura: p?.cobertura ?? '',
    abrangencia: p?.abrangencia ?? '',
    coparticipacao: p?.coparticipacao ?? false,
    ativo: p?.ativo ?? true,
    faixas: p ? p.faixas.map((f) => ({ idadeMinima: f.idadeMinima, idadeMaxima: f.idadeMaxima, valor: f.valor })) : FAIXAS_ANS.map((f) => ({ ...f, valor: null })),
  };
}

export function corpoProduto(v: ProdutoFormValor): Record<string, unknown> {
  const t = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase() || null;
  return {
    nome: t(v.nome),
    registroAns: t(v.registroAns),
    acomodacao: t(v.acomodacao),
    cobertura: t(v.cobertura),
    abrangencia: t(v.abrangencia),
    coparticipacao: v.coparticipacao,
    ativo: v.ativo,
    faixas: [...v.faixas]
      .sort((a, b) => (a.idadeMinima ?? 0) - (b.idadeMinima ?? 0))
      .map((f) => ({ idadeMinima: f.idadeMinima, idadeMaxima: f.idadeMaxima, valor: f.valor === null ? null : Math.round(f.valor * 100) / 100 })),
  };
}

/** Rótulo da faixa: "0 a 18 anos", "59 anos ou mais". */
export function rotuloFaixa(f: { idadeMinima: number; idadeMaxima: number }): string {
  return f.idadeMaxima >= 100 ? `${f.idadeMinima} anos ou mais` : `${f.idadeMinima} a ${f.idadeMaxima} anos`;
}

/** Valores depois de um reajuste (mesma regra do back: arredonda em centavos). */
export function reajustar(valor: number, percentual: number): number {
  return Math.round(valor * (1 + percentual / 100) * 100) / 100;
}

// --- Vidas --------------------------------------------------------------------------------

export interface Vida {
  readonly id: number;
  readonly idAssociado: number | null;
  readonly idPessoaTitular: number | null;
  readonly titular: string | null;
  readonly nome: string;
  readonly cpf: string | null;
  readonly vinculo: 'TITULAR' | 'DEPENDENTE';
  readonly parentesco: string | null;
  readonly idade: number | null;
  readonly idProduto: number;
  readonly produto: string;
  readonly idPlano: number;
  readonly plano: string;
  readonly cobranca: Cobranca;
  readonly numeroCarteira: string | null;
  readonly desde: string | null;
  readonly ate: string | null;
  readonly ativo: boolean;
  readonly motivoExclusao: string | null;
  readonly valorAtual: number | null;
}

export function toVida(b: unknown): Vida {
  const r = registro(b);
  return {
    id: id(r),
    idAssociado: readNumber(r, ['idAssociado']),
    idPessoaTitular: readNumber(r, ['idPessoaTitular']),
    titular: txt(r, 'titular'),
    nome: txt(r, 'nome') ?? '—',
    cpf: txt(r, 'cpf'),
    vinculo: txt(r, 'vinculo') === 'DEPENDENTE' ? 'DEPENDENTE' : 'TITULAR',
    parentesco: txt(r, 'parentesco'),
    idade: readNumber(r, ['idade']),
    idProduto: id(r, 'idProduto'),
    produto: txt(r, 'produto') ?? '—',
    idPlano: id(r, 'idPlano'),
    plano: txt(r, 'plano') ?? '—',
    cobranca: cobranca(r),
    numeroCarteira: txt(r, 'numeroCarteira'),
    desde: txt(r, 'desde'),
    ate: txt(r, 'ate'),
    ativo: r['ativo'] === true,
    motivoExclusao: txt(r, 'motivoExclusao'),
    valorAtual: readNumber(r, ['valorAtual']),
  };
}

export const toPaginaVidas = (b: unknown): Pagina<Vida> => pagina(b, toVida);

export function toVidas(b: unknown): Vida[] {
  if (!Array.isArray(b)) throw new UnexpectedResponseError();
  return b.map(toVida);
}

export interface PessoaAdesao {
  readonly idAssociado: number;
  readonly idDependente: number | null;
  readonly nome: string;
  readonly cpf: string | null;
  readonly vinculo: 'TITULAR' | 'DEPENDENTE';
  readonly parentesco: string | null;
  readonly idade: number | null;
  readonly situacao: string | null;
}

export function toPessoas(b: unknown): PessoaAdesao[] {
  if (!Array.isArray(b)) throw new UnexpectedResponseError();
  return b.map((x) => {
    const r = registro(x);
    return {
      idAssociado: id(r, 'idAssociado'),
      idDependente: readNumber(r, ['idDependente']),
      nome: txt(r, 'nome') ?? '—',
      cpf: txt(r, 'cpf'),
      vinculo: txt(r, 'vinculo') === 'DEPENDENTE' ? 'DEPENDENTE' : 'TITULAR',
      parentesco: txt(r, 'parentesco'),
      idade: readNumber(r, ['idade']),
      situacao: txt(r, 'situacao'),
    };
  });
}

/** Chave única de quem vai aderir (titular ou dependente). */
export function chavePessoa(p: Pick<PessoaAdesao, 'idAssociado' | 'idDependente'>): string {
  return `${p.idAssociado}:${p.idDependente ?? 't'}`;
}

/** Valor da faixa para a idade (null se não houver faixa). */
export function valorNaIdade(faixas: readonly Faixa[], idade: number | null): number | null {
  if (idade === null) return null;
  return faixas.find((f) => idade >= f.idadeMinima && idade <= f.idadeMaxima)?.valor ?? null;
}

// --- Conferência --------------------------------------------------------------------------

export interface LinhaConferencia {
  readonly titular: string | null;
  readonly nome: string | null;
  readonly cpf: string | null;
  readonly vinculo: string | null;
  readonly produto: string | null;
  readonly idade: number | null;
  readonly valor: number | null;
}

export interface Conferencia {
  readonly cobranca: Cobranca;
  readonly competencia: string | null;
  readonly vidas: number;
  readonly total: number;
  readonly descontado: number;
  readonly idContaPagar: number | null;
  readonly valorContaPagar: number | null;
  readonly linhas: readonly LinhaConferencia[];
}

export function toConferencia(b: unknown): Conferencia {
  const r = registro(b);
  const linhas = Array.isArray(r['linhas']) ? r['linhas'] : [];
  return {
    cobranca: cobranca(r),
    competencia: txt(r, 'competencia'),
    vidas: num(r, 'vidas'),
    total: num(r, 'total'),
    descontado: num(r, 'descontado'),
    idContaPagar: readNumber(r, ['idContaPagar']),
    valorContaPagar: readNumber(r, ['valorContaPagar']),
    linhas: linhas.map((x) => {
      const l = registro(x);
      return {
        titular: txt(l, 'titular'),
        nome: txt(l, 'nome'),
        cpf: txt(l, 'cpf'),
        vinculo: txt(l, 'vinculo'),
        produto: txt(l, 'produto'),
        idade: readNumber(l, ['idade']),
        valor: readNumber(l, ['valor']),
      };
    }),
  };
}

/** "2027-01" (input month) → "2027-01-01". */
export function competenciaParam(mes: string): string {
  return /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : mes;
}

export function mesAtual(agora: Date = new Date()): string {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}
