/**
 * Finanças da empresa (FinancasController, PR #8 do back-novo).
 *   FINANCAS_VER        painel, listas, fluxo, resultado e exportações
 *   FINANCAS_LANCAR     lançar, editar, baixar, estornar e cancelar; cadastrar fornecedor
 *   FINANCAS_CONFIGURAR contas e categorias
 *
 *   GET  financas/opcoes · financas/painel
 *   GET/POST financas/contas · PUT financas/contas/{id}            (idem categorias e fornecedores)
 *   GET  financas/movimentos?{filtros}&pagina=&tamanho=            → itens, total, resumo
 *   GET  financas/movimentos/arquivo?{filtros}&formato=pdf|xls|csv
 *   POST financas/movimentos → lista criada (parcelas/meses)       · PUT financas/movimentos/{id}
 *   POST financas/movimentos/{id}/baixa | estorno | cancelamento
 *   GET  financas/fluxo?de=&ate=&agrupar=MES|DIA&contas=           · /fluxo/arquivo
 *   GET  financas/resultado?ano=&regime=CAIXA|COMPETENCIA          · /resultado/arquivo
 *
 * As receitas dos associados (débitos pagos do Financeiro) entram sozinhas, só leitura, na conta
 * marcada como "recebe associados". Valores sempre positivos; o tipo diz se entra ou sai.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';
import { maiusculas } from '../../../shared/utils/text';

export const FINANCAS_API = {
  opcoes: '/financas/opcoes',
  painel: '/financas/painel',
  contas: '/financas/contas',
  conta: (id: number) => `/financas/contas/${id}`,
  categorias: '/financas/categorias',
  categoria: (id: number) => `/financas/categorias/${id}`,
  fornecedores: '/financas/fornecedores',
  fornecedor: (id: number) => `/financas/fornecedores/${id}`,
  movimentos: '/financas/movimentos',
  movimentosArquivo: '/financas/movimentos/arquivo',
  movimento: (id: number) => `/financas/movimentos/${id}`,
  baixa: (id: number) => `/financas/movimentos/${id}/baixa`,
  estorno: (id: number) => `/financas/movimentos/${id}/estorno`,
  cancelamento: (id: number) => `/financas/movimentos/${id}/cancelamento`,
  fluxo: '/financas/fluxo',
  fluxoArquivo: '/financas/fluxo/arquivo',
  resultado: '/financas/resultado',
  resultadoArquivo: '/financas/resultado/arquivo',
} as const;

// --- Tipos -----------------------------------------------------------------------------

export type TipoMovimento = 'RECEITA' | 'DESPESA' | 'TRANSFERENCIA';
export type SituacaoMovimento = 'ABERTO' | 'ATRASADO' | 'PAGO' | 'CANCELADO';
export type TipoConta = 'CAIXA' | 'CORRENTE' | 'POUPANCA' | 'APLICACAO' | 'OUTRA';

export const TIPOS_CONTA: readonly { key: TipoConta; nome: string }[] = [
  { key: 'CORRENTE', nome: 'Conta corrente' },
  { key: 'POUPANCA', nome: 'Poupança' },
  { key: 'APLICACAO', nome: 'Aplicação' },
  { key: 'CAIXA', nome: 'Caixa (dinheiro)' },
  { key: 'OUTRA', nome: 'Outra' },
];

export interface Opcao {
  readonly id: number;
  readonly nome: string;
}

export interface Conta {
  readonly id: number;
  readonly nome: string;
  readonly tipo: TipoConta;
  readonly idBanco: number | null;
  readonly banco: string | null;
  readonly agencia: string | null;
  readonly numero: string | null;
  readonly saldoInicial: number;
  readonly dataSaldoInicial: string | null;
  readonly recebeAssociados: boolean;
  readonly ativa: boolean;
  readonly saldoAtual: number;
}

export interface Categoria {
  readonly id: number;
  readonly nome: string;
  readonly tipo: 'RECEITA' | 'DESPESA';
  readonly idPai: number | null;
  readonly pai: string | null;
  readonly ativa: boolean;
}

export interface Fornecedor {
  readonly id: number;
  readonly nome: string;
  readonly documento: string | null;
  readonly telefone: string | null;
  readonly email: string | null;
  readonly chavePix: string | null;
  readonly observacao: string | null;
  readonly ativo: boolean;
}

export interface OpcoesFinancas {
  readonly contas: readonly Conta[];
  readonly categorias: readonly Categoria[];
  readonly departamentos: readonly Opcao[];
  readonly formasPagamento: readonly Opcao[];
  readonly bancos: readonly Opcao[];
}

export interface Movimento {
  readonly id: number;
  readonly tipo: TipoMovimento;
  readonly descricao: string;
  readonly idCategoria: number | null;
  readonly categoria: string | null;
  readonly idDepartamento: number | null;
  readonly departamento: string | null;
  readonly idFornecedor: number | null;
  readonly fornecedor: string | null;
  readonly idConta: number | null;
  readonly conta: string | null;
  readonly idContaDestino: number | null;
  readonly contaDestino: string | null;
  readonly valor: number;
  readonly dataCompetencia: string | null;
  readonly dataVencimento: string;
  readonly dataPagamento: string | null;
  readonly valorPago: number | null;
  readonly idFormaPagamento: number | null;
  readonly formaPagamento: string | null;
  readonly documento: string | null;
  readonly observacao: string | null;
  readonly situacao: SituacaoMovimento;
  readonly motivoCancelamento: string | null;
  readonly grupo: string | null;
  readonly parcela: number | null;
  readonly totalParcelas: number | null;
  readonly criadoPor: string | null;
  readonly criadoEm: string | null;
  readonly baixadoPor: string | null;
  /** FOLHA = gerado pela folha de pagamento (só muda reabrindo a folha); EXTRATO = criado na conciliação. */
  readonly origem: string | null;
  readonly idOrigem: number | null;
}

export interface Resumo {
  readonly quantidade: number;
  readonly total: number;
  readonly pago: number;
  readonly aberto: number;
  readonly atrasado: number;
}

export interface PaginaMovimentos {
  readonly itens: readonly Movimento[];
  readonly total: number;
  readonly pagina: number;
  readonly tamanho: number;
  readonly resumo: Resumo;
}

export interface ValorNomeado {
  readonly nome: string;
  readonly valor: number;
}

export interface MesValores {
  readonly ano: number;
  readonly mes: number;
  readonly entradas: number;
  readonly saidas: number;
}

export interface PainelFinancas {
  readonly saldoTotal: number;
  readonly contas: readonly Conta[];
  readonly aPagarHoje: number;
  readonly aPagar7Dias: number;
  readonly aPagarAtrasado: number;
  readonly qtdPagarAtrasado: number;
  readonly aReceberAberto: number;
  readonly aReceberAtrasado: number;
  readonly receitasMes: number;
  readonly associadosMes: number;
  readonly despesasMes: number;
  readonly associadosAReceber: number;
  readonly proximos: readonly Movimento[];
  readonly atrasados: readonly Movimento[];
  readonly despesasPorCategoria: readonly ValorNomeado[];
  readonly evolucao: readonly MesValores[];
  /** Colaboradores ativos (sem terceirizados) e a soma dos salários: custo mensal previsto da folha. */
  readonly colaboradores: number;
  readonly folhaPrevista: number;
}

export interface Periodo {
  readonly inicio: string;
  readonly fim: string;
  readonly rotulo: string;
  readonly futuro: boolean;
  readonly entradas: number;
  readonly associados: number;
  readonly saidas: number;
  readonly transferencias: number;
  readonly entradasPrevistas: number;
  readonly associadosPrevistos: number;
  readonly saidasPrevistas: number;
  /** Salários previstos (folha da competência anterior ainda não fechada; paga dia 5). */
  readonly folhaPrevista: number;
  readonly saldoRealizado: number;
  readonly saldoProjetado: number;
}

export interface Fluxo {
  readonly de: string;
  readonly ate: string;
  readonly agrupar: 'MES' | 'DIA';
  readonly saldoInicial: number;
  readonly periodos: readonly Periodo[];
  readonly saldoFinalRealizado: number;
  readonly saldoFinalProjetado: number;
  readonly mediaAssociados: number;
  readonly incluiAssociados: boolean;
  /** A previsão da folha só entra sem filtro de conta. */
  readonly incluiFolha: boolean;
}

export interface LinhaResultado {
  readonly idCategoria: number | null;
  readonly nome: string;
  readonly tipo: 'RECEITA' | 'DESPESA';
  readonly nivel: number;
  readonly valores: readonly number[];
  readonly total: number;
}

export interface Resultado {
  readonly ano: number;
  readonly regime: 'CAIXA' | 'COMPETENCIA';
  readonly receitas: readonly LinhaResultado[];
  readonly despesas: readonly LinhaResultado[];
  readonly totalReceitas: readonly number[];
  readonly totalDespesas: readonly number[];
  readonly resultado: readonly number[];
}

// --- Leitura (respostas do servidor) ----------------------------------------------------

function exigir(body: unknown, o: string): JsonRecord {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return body;
}

function lista(body: unknown, o: string): unknown[] {
  if (!Array.isArray(body)) throw new UnexpectedResponseError();
  return body;
}

const num = (r: JsonRecord, k: string): number => readNumber(r, [k]) ?? 0;
const numOuNulo = (r: JsonRecord, k: string): number | null => readNumber(r, [k]);
const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);
const bool = (r: JsonRecord, k: string): boolean => r[k] === true;

function id(r: JsonRecord, o: string): number {
  const v = readNumber(r, ['id']);
  if (v === null) throw new UnexpectedResponseError();
  return v;
}

export function toOpcao(body: unknown): Opcao | null {
  if (!isRecord(body)) return null;
  const i = readNumber(body, ['id']);
  const n = readString(body, ['nome']);
  return i === null || n === null ? null : { id: i, nome: n };
}

export function toConta(body: unknown): Conta {
  const r = exigir(body, 'conta');
  const tipo = txt(r, 'tipo');
  return {
    id: id(r, 'conta'),
    nome: txt(r, 'nome') ?? '',
    tipo: TIPOS_CONTA.some((t) => t.key === tipo) ? (tipo as TipoConta) : 'OUTRA',
    idBanco: numOuNulo(r, 'idBanco'),
    banco: txt(r, 'banco'),
    agencia: txt(r, 'agencia'),
    numero: txt(r, 'numero'),
    saldoInicial: num(r, 'saldoInicial'),
    dataSaldoInicial: txt(r, 'dataSaldoInicial'),
    recebeAssociados: bool(r, 'recebeAssociados'),
    ativa: bool(r, 'ativa'),
    saldoAtual: num(r, 'saldoAtual'),
  };
}

export function toCategoria(body: unknown): Categoria {
  const r = exigir(body, 'categoria');
  return {
    id: id(r, 'categoria'),
    nome: txt(r, 'nome') ?? '',
    tipo: txt(r, 'tipo') === 'RECEITA' ? 'RECEITA' : 'DESPESA',
    idPai: numOuNulo(r, 'idPai'),
    pai: txt(r, 'pai'),
    ativa: bool(r, 'ativa'),
  };
}

export function toFornecedor(body: unknown): Fornecedor {
  const r = exigir(body, 'fornecedor');
  return {
    id: id(r, 'fornecedor'),
    nome: txt(r, 'nome') ?? '',
    documento: txt(r, 'documento'),
    telefone: txt(r, 'telefone'),
    email: txt(r, 'email'),
    chavePix: txt(r, 'chavePix'),
    observacao: txt(r, 'observacao'),
    ativo: bool(r, 'ativo'),
  };
}

export const toContas = (b: unknown): Conta[] => lista(b, 'contas').map(toConta);
export const toCategorias = (b: unknown): Categoria[] => lista(b, 'categorias').map(toCategoria);
export const toFornecedores = (b: unknown): Fornecedor[] => lista(b, 'fornecedores').map(toFornecedor);

function opcoes(v: unknown): Opcao[] {
  return Array.isArray(v) ? v.map(toOpcao).filter((o): o is Opcao => o !== null) : [];
}

export function toOpcoesFinancas(body: unknown): OpcoesFinancas {
  const r = exigir(body, 'opções');
  return {
    contas: Array.isArray(r['contas']) ? r['contas'].map(toConta) : [],
    categorias: Array.isArray(r['categorias']) ? r['categorias'].map(toCategoria) : [],
    departamentos: opcoes(r['departamentos']),
    formasPagamento: opcoes(r['formasPagamento']),
    bancos: opcoes(r['bancos']),
  };
}

const SITUACOES: readonly SituacaoMovimento[] = ['ABERTO', 'ATRASADO', 'PAGO', 'CANCELADO'];
const TIPOS: readonly TipoMovimento[] = ['RECEITA', 'DESPESA', 'TRANSFERENCIA'];

export function toMovimento(body: unknown): Movimento {
  const r = exigir(body, 'lançamento');
  const tipo = txt(r, 'tipo');
  const situacao = txt(r, 'situacao');
  const venc = txt(r, 'dataVencimento');
  if (!TIPOS.includes(tipo as TipoMovimento) || venc === null) throw new UnexpectedResponseError();
  return {
    id: id(r, 'lançamento'),
    tipo: tipo as TipoMovimento,
    descricao: txt(r, 'descricao') ?? '',
    idCategoria: numOuNulo(r, 'idCategoria'),
    categoria: txt(r, 'categoria'),
    idDepartamento: numOuNulo(r, 'idDepartamento'),
    departamento: txt(r, 'departamento'),
    idFornecedor: numOuNulo(r, 'idFornecedor'),
    fornecedor: txt(r, 'fornecedor'),
    idConta: numOuNulo(r, 'idConta'),
    conta: txt(r, 'conta'),
    idContaDestino: numOuNulo(r, 'idContaDestino'),
    contaDestino: txt(r, 'contaDestino'),
    valor: num(r, 'valor'),
    dataCompetencia: txt(r, 'dataCompetencia'),
    dataVencimento: venc,
    dataPagamento: txt(r, 'dataPagamento'),
    valorPago: numOuNulo(r, 'valorPago'),
    idFormaPagamento: numOuNulo(r, 'idFormaPagamento'),
    formaPagamento: txt(r, 'formaPagamento'),
    documento: txt(r, 'documento'),
    observacao: txt(r, 'observacao'),
    situacao: SITUACOES.includes(situacao as SituacaoMovimento) ? (situacao as SituacaoMovimento) : 'ABERTO',
    motivoCancelamento: txt(r, 'motivoCancelamento'),
    grupo: txt(r, 'grupo'),
    parcela: numOuNulo(r, 'parcela'),
    totalParcelas: numOuNulo(r, 'totalParcelas'),
    criadoPor: txt(r, 'criadoPor'),
    criadoEm: txt(r, 'criadoEm'),
    baixadoPor: txt(r, 'baixadoPor'),
    origem: txt(r, 'origem'),
    idOrigem: numOuNulo(r, 'idOrigem'),
  };
}

export const toMovimentos = (b: unknown): Movimento[] => lista(b, 'lançamentos').map(toMovimento);

export function toPaginaMovimentos(body: unknown): PaginaMovimentos {
  const r = exigir(body, 'lançamentos');
  const res: JsonRecord = isRecord(r['resumo']) ? r['resumo'] : {};
  return {
    itens: lista(r['itens'], 'lançamentos').map(toMovimento),
    total: num(r, 'total'),
    pagina: num(r, 'pagina'),
    tamanho: num(r, 'tamanho'),
    resumo: {
      quantidade: num(res, 'quantidade'),
      total: num(res, 'total'),
      pago: num(res, 'pago'),
      aberto: num(res, 'aberto'),
      atrasado: num(res, 'atrasado'),
    },
  };
}

export function toPainelFinancas(body: unknown): PainelFinancas {
  const r = exigir(body, 'painel');
  const arr = (k: string): unknown[] => (Array.isArray(r[k]) ? (r[k] as unknown[]) : []);
  return {
    saldoTotal: num(r, 'saldoTotal'),
    contas: arr('contas').map(toConta),
    aPagarHoje: num(r, 'aPagarHoje'),
    aPagar7Dias: num(r, 'aPagar7Dias'),
    aPagarAtrasado: num(r, 'aPagarAtrasado'),
    qtdPagarAtrasado: num(r, 'qtdPagarAtrasado'),
    aReceberAberto: num(r, 'aReceberAberto'),
    aReceberAtrasado: num(r, 'aReceberAtrasado'),
    receitasMes: num(r, 'receitasMes'),
    associadosMes: num(r, 'associadosMes'),
    despesasMes: num(r, 'despesasMes'),
    associadosAReceber: num(r, 'associadosAReceber'),
    proximos: arr('proximos').map(toMovimento),
    atrasados: arr('atrasados').map(toMovimento),
    despesasPorCategoria: arr('despesasPorCategoria')
      .filter(isRecord)
      .map((v) => ({ nome: txt(v, 'nome') ?? '—', valor: num(v, 'valor') })),
    evolucao: arr('evolucao')
      .filter(isRecord)
      .map((m) => ({ ano: num(m, 'ano'), mes: num(m, 'mes'), entradas: num(m, 'entradas'), saidas: num(m, 'saidas') })),
    colaboradores: num(r, 'colaboradores'),
    folhaPrevista: num(r, 'folhaPrevista'),
  };
}

export function toFluxo(body: unknown): Fluxo {
  const r = exigir(body, 'fluxo');
  return {
    de: txt(r, 'de') ?? '',
    ate: txt(r, 'ate') ?? '',
    agrupar: txt(r, 'agrupar') === 'DIA' ? 'DIA' : 'MES',
    saldoInicial: num(r, 'saldoInicial'),
    periodos: lista(r['periodos'], 'fluxo')
      .filter(isRecord)
      .map((p) => ({
        inicio: txt(p, 'inicio') ?? '',
        fim: txt(p, 'fim') ?? '',
        rotulo: txt(p, 'rotulo') ?? '',
        futuro: bool(p, 'futuro'),
        entradas: num(p, 'entradas'),
        associados: num(p, 'associados'),
        saidas: num(p, 'saidas'),
        transferencias: num(p, 'transferencias'),
        entradasPrevistas: num(p, 'entradasPrevistas'),
        associadosPrevistos: num(p, 'associadosPrevistos'),
        saidasPrevistas: num(p, 'saidasPrevistas'),
        folhaPrevista: num(p, 'folhaPrevista'),
        saldoRealizado: num(p, 'saldoRealizado'),
        saldoProjetado: num(p, 'saldoProjetado'),
      })),
    saldoFinalRealizado: num(r, 'saldoFinalRealizado'),
    saldoFinalProjetado: num(r, 'saldoFinalProjetado'),
    mediaAssociados: num(r, 'mediaAssociados'),
    incluiAssociados: bool(r, 'incluiAssociados'),
    incluiFolha: bool(r, 'incluiFolha'),
  };
}

function doze(v: unknown): number[] {
  const a = Array.isArray(v) ? v.map((x) => (typeof x === 'number' ? x : Number(x) || 0)) : [];
  return Array.from({ length: 12 }, (_, i) => a[i] ?? 0);
}

function toLinha(v: unknown): LinhaResultado | null {
  if (!isRecord(v)) return null;
  return {
    idCategoria: numOuNulo(v, 'idCategoria'),
    nome: txt(v, 'nome') ?? '',
    tipo: txt(v, 'tipo') === 'RECEITA' ? 'RECEITA' : 'DESPESA',
    nivel: num(v, 'nivel'),
    valores: doze(v['valores']),
    total: num(v, 'total'),
  };
}

export function toResultado(body: unknown): Resultado {
  const r = exigir(body, 'resultado');
  const linhas = (k: string) => (Array.isArray(r[k]) ? r[k].map(toLinha).filter((l): l is LinhaResultado => l !== null) : []);
  return {
    ano: num(r, 'ano'),
    regime: txt(r, 'regime') === 'COMPETENCIA' ? 'COMPETENCIA' : 'CAIXA',
    receitas: linhas('receitas'),
    despesas: linhas('despesas'),
    totalReceitas: doze(r['totalReceitas']),
    totalDespesas: doze(r['totalDespesas']),
    resultado: doze(r['resultado']),
  };
}

// --- Valores em reais --------------------------------------------------------------------

/**
 * Texto digitado → número. Aceita "1.234,56", "1234,56", "1234.56" e "R$ 10".
 * Retorna null se não for um valor válido.
 */
export function lerValor(texto: string | null | undefined): number | null {
  let t = (texto ?? '').replace(/R\$|\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** 1234.5 → "1.234,50" (para preencher o campo de valor). */
export function valorParaCampo(v: number | null | undefined): string {
  return v === null || v === undefined ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function moeda(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Mesmo cálculo do servidor: parcelas iguais (truncadas) e o resto dos centavos na última. */
export function dividirParcelas(total: number, n: number): number[] {
  if (n < 1) return [];
  const centavos = Math.round(total * 100);
  const parte = Math.floor(centavos / n);
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? parte : centavos - parte * (n - 1)) / 100);
}

// --- Rótulos -------------------------------------------------------------------------------

export const ROTULO_TIPO: Readonly<Record<TipoMovimento, string>> = {
  RECEITA: 'Receita',
  DESPESA: 'Despesa',
  TRANSFERENCIA: 'Transferência',
};

export function rotuloSituacao(m: Pick<Movimento, 'situacao' | 'tipo'>): string {
  switch (m.situacao) {
    case 'PAGO':
      return m.tipo === 'RECEITA' ? 'Recebido' : m.tipo === 'TRANSFERENCIA' ? 'Transferido' : 'Pago';
    case 'ATRASADO':
      return 'Atrasado';
    case 'CANCELADO':
      return 'Cancelado';
    default:
      return 'Em aberto';
  }
}

export function tomSituacao(s: SituacaoMovimento): 'success' | 'warning' | 'danger' | 'neutral' {
  return s === 'PAGO' ? 'success' : s === 'ATRASADO' ? 'danger' : s === 'CANCELADO' ? 'neutral' : 'warning';
}

export function rotuloTipoConta(t: TipoConta): string {
  return TIPOS_CONTA.find((x) => x.key === t)?.nome ?? t;
}

/** "2026-03-01" → "mar/26". */
export function rotuloMes(ano: number, mes: number): string {
  const n = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][mes - 1] ?? '?';
  return `${n}/${String(ano).slice(2)}`;
}

/** Categorias de um tipo, com a principal antes das subcategorias (como vêm do servidor). */
export function categoriasDoTipo(cats: readonly Categoria[], tipo: 'RECEITA' | 'DESPESA', incluirInativas = false): Categoria[] {
  return cats.filter((c) => c.tipo === tipo && (incluirInativas || c.ativa));
}

export function nomeCategoria(c: Categoria): string {
  return c.pai ? `${c.pai} › ${c.nome}` : c.nome;
}

// --- Filtro da lista -------------------------------------------------------------------------

export type Aba = 'TODOS' | 'DESPESA' | 'RECEITA' | 'TRANSFERENCIA';
export type FiltroSituacao = '' | 'PENDENTE' | 'ABERTO' | 'ATRASADO' | 'PAGO' | 'CANCELADO';
export type CampoData = 'VENCIMENTO' | 'PAGAMENTO' | 'COMPETENCIA';

export interface FiltroMovimentos {
  readonly aba: Aba;
  readonly situacao: FiltroSituacao;
  readonly categoria: number | null;
  readonly conta: number | null;
  readonly fornecedor: number | null;
  readonly departamento: number | null;
  readonly data: CampoData;
  readonly de: string;
  readonly ate: string;
  readonly texto: string;
}

export const SITUACOES_FILTRO: readonly { key: FiltroSituacao; nome: string }[] = [
  { key: '', nome: 'Todas (menos canceladas)' },
  { key: 'PENDENTE', nome: 'A pagar / a receber' },
  { key: 'ATRASADO', nome: 'Atrasadas' },
  { key: 'ABERTO', nome: 'Em aberto, no prazo' },
  { key: 'PAGO', nome: 'Pagas / recebidas' },
  { key: 'CANCELADO', nome: 'Canceladas' },
];

interface LeitorUrl {
  get(nome: string): string | null;
}

const ABAS: readonly Aba[] = ['TODOS', 'DESPESA', 'RECEITA', 'TRANSFERENCIA'];
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

function idDaUrl(v: string | null): number | null {
  const n = Number(v);
  return v && Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function filtroDaUrl(p: LeitorUrl): FiltroMovimentos {
  const aba = (p.get('tipo') ?? '').toUpperCase();
  const sit = (p.get('situacao') ?? '').toUpperCase();
  const data = (p.get('data') ?? '').toUpperCase();
  const de = p.get('de') ?? '';
  const ate = p.get('ate') ?? '';
  return {
    aba: ABAS.includes(aba as Aba) ? (aba as Aba) : 'TODOS',
    situacao: SITUACOES_FILTRO.some((s) => s.key === sit) ? (sit as FiltroSituacao) : '',
    categoria: idDaUrl(p.get('categoria')),
    conta: idDaUrl(p.get('conta')),
    fornecedor: idDaUrl(p.get('fornecedor')),
    departamento: idDaUrl(p.get('centro')),
    data: data === 'PAGAMENTO' || data === 'COMPETENCIA' ? data : 'VENCIMENTO',
    de: DATA_ISO.test(de) ? de : '',
    ate: DATA_ISO.test(ate) ? ate : '',
    texto: (p.get('busca') ?? '').trim(),
  };
}

/** Filtro → parâmetros da API (sem página). */
export function paramsMovimentos(f: FiltroMovimentos, extra: Record<string, string | number> = {}): HttpParams {
  let p = new HttpParams();
  if (f.aba !== 'TODOS') p = p.set('tipo', f.aba);
  if (f.situacao) p = p.set('situacao', f.situacao);
  if (f.categoria !== null) p = p.set('categorias', f.categoria);
  if (f.conta !== null) p = p.set('contas', f.conta);
  if (f.fornecedor !== null) p = p.set('fornecedores', f.fornecedor);
  if (f.departamento !== null) p = p.set('departamentos', f.departamento);
  if (f.de || f.ate) p = p.set('data', f.data);
  if (f.de) p = p.set('de', f.de);
  if (f.ate) p = p.set('ate', f.ate);
  if (f.texto) p = p.set('texto', f.texto);
  for (const [k, v] of Object.entries(extra)) p = p.set(k, v);
  return p;
}

// --- Corpo das requisições (nunca envia id na criação) ----------------------------------------

export type Repeticao = 'NENHUMA' | 'PARCELADO' | 'MENSAL';

export interface DadosMovimento {
  readonly tipo: TipoMovimento;
  readonly descricao: string;
  readonly idCategoria: number | null;
  readonly idDepartamento: number | null;
  readonly idFornecedor: number | null;
  readonly idConta: number | null;
  readonly idContaDestino: number | null;
  readonly valor: string;
  readonly dataCompetencia: string;
  readonly dataVencimento: string;
  readonly idFormaPagamento: number | null;
  readonly documento: string;
  readonly observacao: string;
  readonly repeticao: Repeticao;
  readonly quantidade: number | null;
  readonly pago: boolean;
  readonly dataPagamento: string;
}

const vazioNulo = (s: string): string | null => (s.trim() ? s.trim() : null);

export function corpoNovoMovimento(d: DadosMovimento): Record<string, unknown> {
  const transf = d.tipo === 'TRANSFERENCIA';
  return {
    tipo: d.tipo,
    descricao: vazioNulo(maiusculas(d.descricao)),
    idCategoria: transf ? null : d.idCategoria,
    idDepartamento: transf ? null : d.idDepartamento,
    idFornecedor: transf ? null : d.idFornecedor,
    idConta: d.idConta,
    idContaDestino: transf ? d.idContaDestino : null,
    valor: lerValor(d.valor),
    dataCompetencia: transf ? null : vazioNulo(d.dataCompetencia),
    dataVencimento: d.dataVencimento || null,
    idFormaPagamento: transf ? null : d.idFormaPagamento,
    documento: vazioNulo(maiusculas(d.documento)),
    observacao: vazioNulo(d.observacao),
    repeticao: transf ? 'NENHUMA' : d.repeticao,
    quantidade: transf || d.repeticao === 'NENHUMA' ? null : d.quantidade,
    pago: transf ? true : d.repeticao === 'NENHUMA' && d.pago,
    dataPagamento: transf ? d.dataVencimento || null : d.pago && d.repeticao === 'NENHUMA' ? d.dataPagamento || null : null,
  };
}

export function corpoEdicao(d: DadosMovimento, escopo: 'ESTE' | 'ABERTOS_DO_GRUPO'): Record<string, unknown> {
  return {
    descricao: vazioNulo(maiusculas(d.descricao)),
    idCategoria: d.idCategoria,
    idDepartamento: d.idDepartamento,
    idFornecedor: d.idFornecedor,
    idConta: d.idConta,
    valor: lerValor(d.valor),
    dataCompetencia: vazioNulo(d.dataCompetencia),
    dataVencimento: vazioNulo(d.dataVencimento),
    idFormaPagamento: d.idFormaPagamento,
    documento: vazioNulo(maiusculas(d.documento)),
    observacao: vazioNulo(d.observacao),
    escopo,
  };
}

/** Problemas do formulário antes de enviar (o servidor valida de novo). */
export function errosMovimento(d: DadosMovimento, hoje: string, novo: boolean): string[] {
  const e: string[] = [];
  const v = lerValor(d.valor);
  if (v === null || v <= 0) e.push('Informe um valor maior que zero.');
  if (!d.dataVencimento) e.push(d.tipo === 'TRANSFERENCIA' ? 'Informe a data da transferência.' : 'Informe o vencimento.');
  if (d.tipo === 'TRANSFERENCIA') {
    if (d.idConta === null || d.idContaDestino === null) e.push('Escolha as contas de origem e de destino.');
    else if (d.idConta === d.idContaDestino) e.push('Origem e destino precisam ser contas diferentes.');
    if (d.dataVencimento && d.dataVencimento > hoje) e.push('A transferência não pode ter data futura.');
    return e;
  }
  if (!d.descricao.trim()) e.push('Informe a descrição.');
  if (d.idCategoria === null) e.push('Escolha a categoria.');
  if (novo && d.repeticao !== 'NENHUMA' && (d.quantidade === null || d.quantidade < 2 || d.quantidade > 120)) {
    e.push('Quantidade de parcelas/meses: de 2 a 120.');
  }
  if (novo && d.pago && d.repeticao === 'NENHUMA') {
    if (!d.dataPagamento) e.push('Informe a data do pagamento.');
    else if (d.dataPagamento > hoje) e.push('A data do pagamento não pode ser futura.');
    if (d.idConta === null) e.push('Informe a conta em que foi pago/recebido.');
  }
  return e;
}

export interface DadosConta {
  readonly nome: string;
  readonly tipo: TipoConta;
  readonly idBanco: number | null;
  readonly agencia: string;
  readonly numero: string;
  readonly saldoInicial: string;
  readonly dataSaldoInicial: string;
  readonly recebeAssociados: boolean;
  readonly ativa: boolean;
}

/** Saldo inicial aceita negativo ("-1.234,56"). */
export function corpoConta(d: DadosConta): Record<string, unknown> {
  const neg = d.saldoInicial.trim().startsWith('-');
  const v = lerValor(d.saldoInicial.replace('-', '')) ?? 0;
  return {
    nome: maiusculas(d.nome),
    tipo: d.tipo,
    idBanco: d.tipo === 'CAIXA' ? null : d.idBanco,
    agencia: d.tipo === 'CAIXA' ? null : vazioNulo(d.agencia),
    numero: d.tipo === 'CAIXA' ? null : vazioNulo(d.numero),
    saldoInicial: neg ? -v : v,
    dataSaldoInicial: d.dataSaldoInicial || null,
    recebeAssociados: d.recebeAssociados,
    ativa: d.ativa,
  };
}

export function corpoCategoria(nome: string, tipo: 'RECEITA' | 'DESPESA', idPai: number | null, ativa: boolean): Record<string, unknown> {
  return { nome: maiusculas(nome), tipo, idPai, ativa };
}

export interface DadosFornecedor {
  readonly nome: string;
  readonly documento: string;
  readonly telefone: string;
  readonly email: string;
  readonly chavePix: string;
  readonly observacao: string;
  readonly ativo: boolean;
}

export function corpoFornecedor(d: DadosFornecedor): Record<string, unknown> {
  return {
    nome: maiusculas(d.nome),
    documento: vazioNulo(d.documento.replace(/\D/g, '')),
    telefone: vazioNulo(d.telefone.replace(/\D/g, '')),
    email: vazioNulo(d.email.toLowerCase()),
    chavePix: vazioNulo(d.chavePix),
    observacao: vazioNulo(d.observacao),
    ativo: d.ativo,
  };
}

// --- Fluxo e resultado (filtros da URL) ---------------------------------------------------

export interface FiltroFluxo {
  readonly agrupar: 'MES' | 'DIA';
  /** yyyy-MM (mês) ou yyyy-MM-dd (dia); vazio = padrão do servidor. */
  readonly de: string;
  readonly ate: string;
  readonly conta: number | null;
}

const MES = /^\d{4}-\d{2}$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Lê o filtro da URL (?agrupar=DIA&de=&ate=&conta=). */
export function filtroFluxoDaUrl(p: { get(n: string): string | null }): FiltroFluxo {
  const agrupar = (p.get('agrupar') ?? '').toUpperCase() === 'DIA' ? 'DIA' : 'MES';
  const ok = agrupar === 'DIA' ? DIA : MES;
  const de = p.get('de') ?? '';
  const ate = p.get('ate') ?? '';
  const conta = Number(p.get('conta'));
  return {
    agrupar,
    de: ok.test(de) ? de : '',
    ate: ok.test(ate) ? ate : '',
    conta: Number.isSafeInteger(conta) && conta > 0 ? conta : null,
  };
}

/** Filtro do fluxo → parâmetros (mês vira o primeiro/último dia; o servidor completa o mês). */
export function paramsFluxo(f: FiltroFluxo): HttpParams {
  let p = new HttpParams().set('agrupar', f.agrupar);
  if (f.de) p = p.set('de', f.agrupar === 'MES' ? `${f.de}-01` : f.de);
  if (f.ate) p = p.set('ate', f.agrupar === 'MES' ? `${f.ate}-01` : f.ate);
  if (f.conta !== null) p = p.set('contas', f.conta);
  return p;
}

/** Primeiro período em que o saldo projetado fica negativo (aviso). */
export function primeiroNegativo(f: Fluxo): string | null {
  return f.periodos.find((p) => p.futuro && p.saldoProjetado < 0)?.rotulo ?? null;
}

/** Linhas visíveis: subcategorias só quando a principal está aberta. */
export function linhasVisiveis(l: readonly LinhaResultado[], abertas: ReadonlySet<number>): LinhaResultado[] {
  const out: LinhaResultado[] = [];
  let paiAberto = false;
  for (const x of l) {
    if (x.nivel === 0) {
      paiAberto = x.idCategoria !== null && abertas.has(x.idCategoria);
      out.push(x);
    } else if (paiAberto) {
      out.push(x);
    }
  }
  return out;
}

