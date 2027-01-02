/**
 * Configurações › Pix Automático (PixConfiguracaoController, back-novo). CONFIGURACOES_PIX.
 * Segredos (client secret, certificado, senha, segredo do webhook) nunca vêm do servidor: só "preenchido".
 */

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { isRecord, readNumber, readString } from '../../../shared/utils/json-read';

export const PIX_CONFIG_API = {
  config: '/configuracoes/pix',
  certificado: '/configuracoes/pix/certificado',
  webhook: '/configuracoes/pix/webhook-segredo',
  teste: '/configuracoes/pix/teste',
} as const;

/** Caixa: token de homologação e de produção, conforme o manual do Pix Automático. */
export const TOKEN_CAIXA = {
  homologacao: 'https://logindes.caixa.gov.br/auth/realms/internet/protocol/openid-connect/token',
  producao: 'https://loginservicos.caixa.gov.br/auth/realms/internet/protocol/openid-connect/token',
} as const;

export const TIPOS_CONTA = [
  { key: 'CORRENTE', nome: 'Conta corrente' },
  { key: 'POUPANCA', nome: 'Poupança' },
  { key: 'PAGAMENTO', nome: 'Conta de pagamento' },
] as const;

export const RETENTATIVAS = [
  { key: 'NAO_PERMITE', nome: 'Não tentar de novo' },
  { key: 'PERMITE_3R_7D', nome: 'Até 3 novas tentativas em 7 dias' },
] as const;

export interface PixConfigTela {
  ativo: boolean;
  apiUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecretDefinido: boolean;
  certificado: string | null;
  certificadoValidade: string | null;
  certificadoSenhaDefinida: boolean;
  agencia: string;
  conta: string;
  tipoConta: string;
  diaVencimento: number;
  retentativa: string;
  webhookDefinido: boolean;
  objeto: string;
  doAmbiente: string[];
  pendencias: string[];
  operante: boolean;
  criptografiaPronta: boolean;
  alteradoEm: string | null;
  alteradoPor: string | null;
}

export interface PixConfigForm {
  ativo: boolean;
  apiUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  agencia: string;
  conta: string;
  tipoConta: string;
  diaVencimento: number | null;
  retentativa: string;
  objeto: string;
}

export function toPixConfig(v: unknown): PixConfigTela {
  if (!isRecord(v)) throw new UnexpectedResponseError();
  const lista = (k: string) => (Array.isArray(v[k]) ? (v[k] as unknown[]).filter((x): x is string => typeof x === 'string') : []);
  return {
    ativo: v['ativo'] === true,
    apiUrl: readString(v, ['apiUrl']) ?? '',
    tokenUrl: readString(v, ['tokenUrl']) ?? '',
    clientId: readString(v, ['clientId']) ?? '',
    clientSecretDefinido: v['clientSecretDefinido'] === true,
    certificado: readString(v, ['certificado']),
    certificadoValidade: readString(v, ['certificadoValidade']),
    certificadoSenhaDefinida: v['certificadoSenhaDefinida'] === true,
    agencia: readString(v, ['agencia']) ?? '',
    conta: readString(v, ['conta']) ?? '',
    tipoConta: readString(v, ['tipoConta']) ?? 'CORRENTE',
    diaVencimento: readNumber(v, ['diaVencimento']) ?? 10,
    retentativa: readString(v, ['retentativa']) ?? 'NAO_PERMITE',
    webhookDefinido: v['webhookDefinido'] === true,
    objeto: readString(v, ['objeto']) ?? '',
    doAmbiente: lista('doAmbiente'),
    pendencias: lista('pendencias'),
    operante: v['operante'] === true,
    criptografiaPronta: v['criptografiaPronta'] !== false,
    alteradoEm: readString(v, ['alteradoEm']),
    alteradoPor: readString(v, ['alteradoPor']),
  };
}

export function toTeste(v: unknown): { ok: boolean; mensagem: string } {
  if (!isRecord(v)) throw new UnexpectedResponseError();
  return { ok: v['ok'] === true, mensagem: readString(v, ['mensagem']) ?? '' };
}

/** Corpo do PUT. Client secret vazio = mantém o guardado (nunca manda o que não foi digitado). */
export function corpoPixConfig(f: PixConfigForm): Record<string, unknown> {
  const t = (s: string) => (s.trim() ? s.trim() : null);
  return {
    ativo: f.ativo,
    apiUrl: t(f.apiUrl),
    tokenUrl: t(f.tokenUrl),
    clientId: t(f.clientId),
    clientSecret: t(f.clientSecret),
    agencia: t(f.agencia),
    conta: t(f.conta),
    tipoConta: t(f.tipoConta),
    diaVencimento: f.diaVencimento,
    retentativa: t(f.retentativa),
    objeto: t(f.objeto)?.toUpperCase() ?? null,
  };
}

export function corpoCertificado(arquivo: File, senha: string): FormData {
  const fd = new FormData();
  fd.append('arquivo', arquivo, arquivo.name);
  if (senha) fd.append('senha', senha);
  return fd;
}

export function problemaCertificado(f: File | null): string | null {
  if (!f) return 'Escolha o certificado.';
  const ext = f.name.split('.').pop()?.toLowerCase();
  if (ext !== 'p12' && ext !== 'pfx') return 'O certificado precisa ser .p12 ou .pfx.';
  if (f.size > 64 * 1024) return 'O arquivo é grande demais para um certificado.';
  return null;
}

export function urlHttps(s: string): boolean {
  if (!s.trim()) return true;
  try {
    return new URL(s.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}
