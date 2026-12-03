/**
 * Folha de pagamento básica (FolhaController, PR #8 do back-novo) · permissão FINANCAS_FOLHA.
 *
 *   GET/POST financas/rubricas · PUT financas/rubricas/{id}
 *   GET  financas/folhas?ano=                 · POST financas/folhas {ano, mes, copiarAnterior}
 *   GET  financas/folhas/previsao
 *   GET  financas/folhas/{id}                 · DELETE (só aberta)
 *   GET  financas/folhas/{id}/colaboradores   (ativos fora da folha)
 *   POST financas/folhas/{id}/itens {idFuncionario} · PUT|DELETE financas/folhas/{id}/itens/{idItem}
 *   POST financas/folhas/{id}/itens/{idItem}/lancamentos · DELETE financas/folhas/{id}/lancamentos/{id}
 *   POST financas/folhas/{id}/fechar {dataPagamento, idConta, idCategoriaSalarios, idCategoriaEncargos, observacao}
 *   POST financas/folhas/{id}/reabrir         · GET financas/folhas/{id}/arquivo?formato=
 *
 * Os colaboradores e o salário base vêm do cadastro de Colaboradores. Não há cálculo automático de
 * INSS/IRRF: proventos e descontos são lançados à mão. Fechar gera as contas a pagar.
 */

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';
import { maiusculas } from '../../../shared/utils/text';
import { SituacaoMovimento, lerValor } from './financas-api';

export const FOLHA_API = {
  rubricas: '/financas/rubricas',
  rubrica: (id: number) => `/financas/rubricas/${id}`,
  folhas: '/financas/folhas',
  previsao: '/financas/folhas/previsao',
  folha: (id: number) => `/financas/folhas/${id}`,
  colaboradores: (id: number) => `/financas/folhas/${id}/colaboradores`,
  itens: (id: number) => `/financas/folhas/${id}/itens`,
  item: (id: number, idItem: number) => `/financas/folhas/${id}/itens/${idItem}`,
  lancamentos: (id: number, idItem: number) => `/financas/folhas/${id}/itens/${idItem}/lancamentos`,
  lancamento: (id: number, idLancamento: number) => `/financas/folhas/${id}/lancamentos/${idLancamento}`,
  fechar: (id: number) => `/financas/folhas/${id}/fechar`,
  reabrir: (id: number) => `/financas/folhas/${id}/reabrir`,
  arquivo: (id: number) => `/financas/folhas/${id}/arquivo`,
} as const;

export type TipoRubrica = 'PROVENTO' | 'DESCONTO';

export interface Rubrica {
  readonly id: number;
  readonly nome: string;
  readonly tipo: TipoRubrica;
  readonly recolher: boolean;
  readonly ativa: boolean;
}

export interface ResumoFolha {
  readonly id: number;
  readonly ano: number;
  readonly mes: number;
  readonly status: 'ABERTA' | 'FECHADA';
  readonly dataPagamento: string | null;
  readonly idConta: number | null;
  readonly conta: string | null;
  readonly colaboradores: number;
  readonly proventos: number;
  readonly descontos: number;
  readonly liquido: number;
  readonly aRecolher: number;
  readonly pagos: number;
  readonly criadaPor: string | null;
  readonly fechadaPor: string | null;
  readonly fechadaEm: string | null;
}

export interface LancamentoFolha {
  readonly id: number;
  readonly idRubrica: number;
  readonly rubrica: string;
  readonly tipo: TipoRubrica;
  readonly recolher: boolean;
  readonly descricao: string | null;
  readonly valor: number;
}

export interface ItemFolha {
  readonly id: number;
  readonly idFuncionario: number;
  readonly nome: string;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly salarioBase: number;
  /** Inclui o salário base. */
  readonly proventos: number;
  readonly descontos: number;
  readonly liquido: number;
  readonly lancamentos: readonly LancamentoFolha[];
  readonly idMovimento: number | null;
  readonly situacaoPagamento: SituacaoMovimento | null;
}

export interface ValorRubrica {
  readonly nome: string;
  readonly tipo: TipoRubrica;
  readonly valor: number;
}

export interface Folha {
  readonly resumo: ResumoFolha;
  readonly observacao: string | null;
  readonly itens: readonly ItemFolha[];
  readonly porRubrica: readonly ValorRubrica[];
}

export interface Previsao {
  readonly colaboradores: number;
  readonly salarios: number;
}

export interface OpcaoColaborador {
  readonly id: number;
  readonly nome: string;
}

// --- Leitura ---------------------------------------------------------------------------

const num = (r: JsonRecord, k: string): number => readNumber(r, [k]) ?? 0;
const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);

function exigirId(r: JsonRecord): number {
  const v = readNumber(r, ['id']);
  if (v === null) throw new UnexpectedResponseError();
  return v;
}

const tipoRubrica = (v: string | null): TipoRubrica => (v === 'DESCONTO' ? 'DESCONTO' : 'PROVENTO');

export function toRubrica(body: unknown): Rubrica {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return { id: exigirId(body), nome: txt(body, 'nome') ?? '', tipo: tipoRubrica(txt(body, 'tipo')), recolher: body['recolher'] === true, ativa: body['ativa'] === true };
}

export function toRubricas(body: unknown): Rubrica[] {
  if (!Array.isArray(body)) throw new UnexpectedResponseError();
  return body.map(toRubrica);
}

export function toResumoFolha(body: unknown): ResumoFolha {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return {
    id: exigirId(body),
    ano: num(body, 'ano'),
    mes: num(body, 'mes'),
    status: txt(body, 'status') === 'FECHADA' ? 'FECHADA' : 'ABERTA',
    dataPagamento: txt(body, 'dataPagamento'),
    idConta: readNumber(body, ['idConta']),
    conta: txt(body, 'conta'),
    colaboradores: num(body, 'colaboradores'),
    proventos: num(body, 'proventos'),
    descontos: num(body, 'descontos'),
    liquido: num(body, 'liquido'),
    aRecolher: num(body, 'aRecolher'),
    pagos: num(body, 'pagos'),
    criadaPor: txt(body, 'criadaPor'),
    fechadaPor: txt(body, 'fechadaPor'),
    fechadaEm: txt(body, 'fechadaEm'),
  };
}

export function toResumos(body: unknown): ResumoFolha[] {
  if (!Array.isArray(body)) throw new UnexpectedResponseError();
  return body.map(toResumoFolha);
}

const SITUACOES: readonly SituacaoMovimento[] = ['ABERTO', 'ATRASADO', 'PAGO', 'CANCELADO'];

function toItem(v: unknown): ItemFolha {
  if (!isRecord(v)) throw new UnexpectedResponseError();
  const sit = txt(v, 'situacaoPagamento');
  return {
    id: exigirId(v),
    idFuncionario: num(v, 'idFuncionario'),
    nome: txt(v, 'nome') ?? '',
    cargo: txt(v, 'cargo'),
    departamento: txt(v, 'departamento'),
    salarioBase: num(v, 'salarioBase'),
    proventos: num(v, 'proventos'),
    descontos: num(v, 'descontos'),
    liquido: num(v, 'liquido'),
    lancamentos: (Array.isArray(v['lancamentos']) ? v['lancamentos'] : []).filter(isRecord).map((l) => ({
      id: exigirId(l),
      idRubrica: num(l, 'idRubrica'),
      rubrica: txt(l, 'rubrica') ?? '',
      tipo: tipoRubrica(txt(l, 'tipo')),
      recolher: l['recolher'] === true,
      descricao: txt(l, 'descricao'),
      valor: num(l, 'valor'),
    })),
    idMovimento: readNumber(v, ['idMovimento']),
    situacaoPagamento: SITUACOES.includes(sit as SituacaoMovimento) ? (sit as SituacaoMovimento) : null,
  };
}

export function toFolha(body: unknown): Folha {
  if (!isRecord(body) || !Array.isArray(body['itens'])) throw new UnexpectedResponseError();
  return {
    resumo: toResumoFolha(body['resumo']),
    observacao: txt(body, 'observacao'),
    itens: body['itens'].map(toItem),
    porRubrica: (Array.isArray(body['porRubrica']) ? body['porRubrica'] : [])
      .filter(isRecord)
      .map((r) => ({ nome: txt(r, 'nome') ?? '', tipo: tipoRubrica(txt(r, 'tipo')), valor: num(r, 'valor') })),
  };
}

export function toPrevisao(body: unknown): Previsao {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  return { colaboradores: num(body, 'colaboradores'), salarios: num(body, 'salarios') };
}

export function toColaboradores(body: unknown): OpcaoColaborador[] {
  if (!Array.isArray(body)) throw new UnexpectedResponseError();
  return body.filter(isRecord).map((c) => ({ id: exigirId(c), nome: txt(c, 'nome') ?? '' }));
}

// --- Rótulos e corpo -------------------------------------------------------------------

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** 11, 2026 → "Novembro de 2026". */
export function nomeCompetencia(ano: number, mes: number): string {
  const n = MESES[mes - 1] ?? '?';
  return `${n[0].toUpperCase()}${n.slice(1)} de ${ano}`;
}

/** Próxima competência sugerida: a do mês corrente se ainda não existe; senão a seguinte à mais recente. */
export function proximaCompetencia(existentes: readonly { ano: number; mes: number }[], hoje: Date = new Date()): { ano: number; mes: number } {
  const atual = { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 };
  if (!existentes.some((f) => f.ano === atual.ano && f.mes === atual.mes)) return atual;
  const ultima = [...existentes].sort((a, b) => b.ano - a.ano || b.mes - a.mes)[0];
  return ultima.mes === 12 ? { ano: ultima.ano + 1, mes: 1 } : { ano: ultima.ano, mes: ultima.mes + 1 };
}

export function corpoLancamento(idRubrica: number | null, descricao: string, valor: string): Record<string, unknown> {
  return { idRubrica, descricao: descricao.trim() ? maiusculas(descricao) : null, valor: lerValor(valor) };
}

export function corpoRubrica(nome: string, tipo: TipoRubrica, recolher: boolean, ativa: boolean): Record<string, unknown> {
  return { nome: maiusculas(nome), tipo, recolher: tipo === 'DESCONTO' && recolher, ativa };
}

/** Situação do pagamento do líquido no rótulo da tela. */
export function rotuloPagamento(s: SituacaoMovimento | null): string {
  switch (s) {
    case 'PAGO':
      return 'Pago';
    case 'ATRASADO':
      return 'Atrasado';
    case 'CANCELADO':
      return 'Cancelado';
    case 'ABERTO':
      return 'A pagar';
    default:
      return '—';
  }
}
