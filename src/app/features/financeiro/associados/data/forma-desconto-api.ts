/**
 * Ficha financeira › Forma de desconto (FormaDescontoController, back-novo):
 * Pix Automático (autorização e última cobrança) e débito em conta Caixa (conta, formato, optante, último retorno).
 */

import { UnexpectedResponseError } from '../../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../../shared/utils/json-read';

export const formaDescontoUrl = (idAssociado: number) => `/financeiro/associados/${idAssociado}/forma-desconto`;

type Tom = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export interface FormaDesconto {
  formaPagamento: string | null;
  pixAutomatico: boolean;
  debitoEmConta: boolean;
  pix: {
    disponivel: boolean;
    status: string | null;
    contrato: string | null;
    desde: string | null;
    mensagem: string | null;
    ultimaCobranca: { valor: number; vencimento: string | null; status: string; pagamento: string | null; mensagem: string | null } | null;
  };
  debito: {
    banco: string | null;
    agencia: string | null;
    contaFinal: string | null;
    tipoConta: string | null;
    formato: 'ANTIGO' | 'NOVO' | null;
    problemaConta: string | null;
    optante: string;
    optanteDetalhe: string;
    optanteData: string | null;
    ultimoRetorno: { data: string | null; codigo: string | null; descricao: string; valor: number; situacao: string } | null;
    debitadosNoAno: number;
    recusadosNoAno: number;
    historico: { data: string | null; movimento: string; agencia: string | null; contaFinal: string | null }[];
  };
}

function rec(v: unknown): JsonRecord {
  if (!isRecord(v)) throw new UnexpectedResponseError();
  return v;
}

export function toFormaDesconto(v: unknown): FormaDesconto {
  const r = rec(v);
  const p = rec(r['pix']);
  const d = rec(r['debitoConta']);
  const uc = isRecord(p['ultimaCobranca']) ? p['ultimaCobranca'] : null;
  const ur = isRecord(d['ultimoRetorno']) ? d['ultimoRetorno'] : null;
  const formato = readString(d, ['formato']);
  return {
    formaPagamento: readString(r, ['formaPagamento']),
    pixAutomatico: r['pixAutomatico'] === true,
    debitoEmConta: r['debitoEmConta'] === true,
    pix: {
      disponivel: p['disponivel'] === true,
      status: readString(p, ['status']),
      contrato: readString(p, ['contrato']),
      desde: readString(p, ['desde']),
      mensagem: readString(p, ['mensagem']),
      ultimaCobranca: uc
        ? { valor: readNumber(uc, ['valor']) ?? 0, vencimento: readString(uc, ['vencimento']), status: readString(uc, ['status']) ?? '', pagamento: readString(uc, ['pagamento']), mensagem: readString(uc, ['mensagem']) }
        : null,
    },
    debito: {
      banco: readString(d, ['banco']),
      agencia: readString(d, ['agencia']),
      contaFinal: readString(d, ['contaFinal']),
      tipoConta: readString(d, ['tipoConta']),
      formato: formato === 'ANTIGO' || formato === 'NOVO' ? formato : null,
      problemaConta: readString(d, ['problemaConta']),
      optante: readString(d, ['optante']) ?? 'SEM_INFORMACAO',
      optanteDetalhe: readString(d, ['optanteDetalhe']) ?? '',
      optanteData: readString(d, ['optanteData']),
      ultimoRetorno: ur
        ? { data: readString(ur, ['data']), codigo: readString(ur, ['codigo']), descricao: readString(ur, ['descricao']) ?? '', valor: readNumber(ur, ['valor']) ?? 0, situacao: readString(ur, ['situacao']) ?? '' }
        : null,
      debitadosNoAno: readNumber(d, ['debitadosNoAno']) ?? 0,
      recusadosNoAno: readNumber(d, ['recusadosNoAno']) ?? 0,
      historico: Array.isArray(d['historicoOptante'])
        ? d['historicoOptante'].filter(isRecord).map((h) => ({ data: readString(h, ['data']), movimento: readString(h, ['movimento']) ?? '', agencia: readString(h, ['agencia']), contaFinal: readString(h, ['contaFinal']) }))
        : [],
    },
  };
}

export function seloPix(status: string | null): { nome: string; tom: Tom } {
  switch (status) {
    case 'APROVADA': return { nome: 'Autorizado', tom: 'success' };
    case 'CRIADA': return { nome: 'Aguardando autorização no app do banco', tom: 'warning' };
    case 'REJEITADA': return { nome: 'Recusado pelo associado', tom: 'danger' };
    case 'CANCELADA': return { nome: 'Cancelado', tom: 'neutral' };
    case 'EXPIRADA': return { nome: 'Expirado sem autorização', tom: 'neutral' };
    case 'ERRO': return { nome: 'Erro ao criar no banco', tom: 'danger' };
    case null: return { nome: 'Não cadastrado', tom: 'neutral' };
    default: return { nome: status, tom: 'neutral' };
  }
}

export function seloCobrancaPix(status: string): { nome: string; tom: Tom } {
  switch (status) {
    case 'CONCLUIDA': return { nome: 'paga', tom: 'success' };
    case 'AGUARDANDO_ENVIO': return { nome: 'aguardando envio', tom: 'info' };
    case 'CRIADA':
    case 'ATIVA': return { nome: 'no banco', tom: 'info' };
    case 'REJEITADA': return { nome: 'não paga', tom: 'danger' };
    case 'ERRO': return { nome: 'erro no envio', tom: 'danger' };
    default: return { nome: status.toLowerCase(), tom: 'neutral' };
  }
}

export function seloOptante(o: string): { nome: string; tom: Tom } {
  switch (o) {
    case 'CADASTRADO': return { nome: 'Optante cadastrado', tom: 'success' };
    case 'EXCLUIDO': return { nome: 'Excluído dos optantes', tom: 'danger' };
    case 'NAO_CADASTRADO': return { nome: 'Optante não cadastrado', tom: 'danger' };
    default: return { nome: 'Sem retorno da Caixa', tom: 'neutral' };
  }
}
