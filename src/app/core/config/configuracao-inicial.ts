/**
 * Configuração lida ao abrir, antes do Angular iniciar — assim a mesma build serve a qualquer empresa:
 *
 * 1. `config.json` (ao lado do index.html; no Docker é gerado das variáveis de ambiente):
 *    `{ "apiUrl": "https://api.empresa.com.br" }`. Sem o arquivo, vale `environment.api.baseUrl`.
 * 2. `GET {apiUrl}/sistema/marca` → nome, sigla, logo, como chamar os membros (Associado/Afiliado)
 *    e as cores escolhidas em Configurações › Aparência (aplicadas no <html> antes da primeira tela).
 * 3. `GET {apiUrl}/sistema/situacao` → ATIVA, SOMENTE_LEITURA ou BLOQUEADA.
 *
 * Os valores entram no objeto `environment` antes de qualquer módulo da aplicação ser carregado
 * (main.ts importa o resto só depois), então TERMOS, títulos e BRANDING já nascem com a marca certa.
 * Qualquer falha mantém os padrões do build: o sistema abre mesmo sem a marca.
 */

import { environment } from '../../../environments/environment';
import { BrandingConfig } from '../../../environments/environment.model';
import { aplicarCores, normalizarHex } from './cores-sistema';

export type SituacaoSistema = 'ATIVA' | 'SOMENTE_LEITURA' | 'BLOQUEADA';

export interface SituacaoInicial {
  readonly situacao: SituacaoSistema;
  readonly mensagem: string | null;
}

export interface Marca {
  readonly nome: string | null;
  readonly sigla: string | null;
  readonly membro: string | null;
  readonly membros: string | null;
  readonly logo: string | null;
  readonly corPrincipal: string | null;
  readonly corEscura: string | null;
}

const TEMPO_LIMITE_MS = 6000;

/** Situação lida ao abrir (o SituacaoSistemaStore começa daqui). */
export let situacaoInicial: SituacaoInicial = { situacao: 'ATIVA', mensagem: null };

/** "https://api.x.com/" → "https://api.x.com"; "" ou inválido → null. */
export function normalizarApiUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\/+$/, '');
  if (t === '') return null;
  if (t.startsWith('/') && !t.startsWith('//')) return t;
  return /^https?:\/\/[^\s/]+/i.test(t) ? t : null;
}

const texto = (v: unknown, max = 200): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null;

export function lerMarca(body: unknown): Marca | null {
  if (typeof body !== 'object' || body === null) return null;
  const r = body as Record<string, unknown>;
  const logo = texto(r['logo'], 500);
  return {
    nome: texto(r['nome']),
    sigla: texto(r['sigla'], 40),
    membro: texto(r['membro'], 40),
    membros: texto(r['membros'], 40),
    // Só caminhos do próprio backend (evita apontar a logo para outro site).
    logo: logo && logo.startsWith('/') && !logo.startsWith('//') ? logo : null,
    corPrincipal: normalizarHex(r['corPrincipal']),
    corEscura: normalizarHex(r['corEscura']),
  };
}

export function lerSituacao(body: unknown): SituacaoInicial | null {
  if (typeof body !== 'object' || body === null) return null;
  const r = body as Record<string, unknown>;
  const s = r['situacao'];
  if (s !== 'ATIVA' && s !== 'SOMENTE_LEITURA' && s !== 'BLOQUEADA') return null;
  return { situacao: s, mensagem: texto(r['mensagem'], 500) };
}

/** Marca da API por cima da do build. "Associado" vira "Afiliado" em todos os textos fixos. */
export function aplicarMarca(base: BrandingConfig, marca: Marca, apiBase: string): BrandingConfig {
  const membro = marca.membro ?? base.terminologia.membro;
  const membros = marca.membros ?? base.terminologia.membros;
  const mudouTermo = membros !== base.terminologia.membros;
  return {
    ...base,
    systemName: mudouTermo ? `Gestão de ${membros}` : base.systemName,
    terminologia: { membro, membros },
    tenant: {
      name: marca.nome ?? base.tenant.name,
      logoUrl: marca.logo ? apiBase + marca.logo : base.tenant.logoUrl,
    },
  };
}

async function buscarJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TEMPO_LIMITE_MS);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal, headers: { Accept: 'application/json' } });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

type Mutavel<T> = { -readonly [K in keyof T]: T[K] };

export async function carregarConfiguracaoInicial(): Promise<void> {
  const env = environment as Mutavel<typeof environment>;
  const cfg = await buscarJson('config.json');
  const apiUrl = normalizarApiUrl(typeof cfg === 'object' && cfg !== null ? (cfg as Record<string, unknown>)['apiUrl'] : null);
  if (apiUrl) env.api = { ...env.api, baseUrl: apiUrl };
  const base = env.api.baseUrl;

  const [marca, situacao] = await Promise.all([buscarJson(`${base}/sistema/marca`), buscarJson(`${base}/sistema/situacao`)]);
  const m = lerMarca(marca);
  if (m) {
    env.branding = aplicarMarca(env.branding, m, base);
    aplicarCores({ principal: m.corPrincipal, escura: m.corEscura });
  }
  const s = lerSituacao(situacao);
  if (s) situacaoInicial = s;

  if (typeof document !== 'undefined') document.title = env.branding.systemName;
}
