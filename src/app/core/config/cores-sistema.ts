/**
 * Cores do sistema escolhidas pela empresa (Administração › Configurações › Aparência).
 *
 * Duas cores de base; o resto da paleta sai delas:
 *  - principal: botões, links, destaques (`--color-primary*`, `--color-accent`, foco).
 *  - escura: menu lateral, títulos, tela de login (`--color-navy-*`).
 * Sem cor escolhida valem os tokens de `styles/_tokens.scss`.
 *
 * Contraste mínimo com o branco (WCAG): principal 4,5:1 (texto de link e botão) e escura 7:1
 * (títulos). O back confere a mesma regra ao salvar.
 */

export interface CoresSistema {
  /** #RRGGBB ou null (padrão). */
  readonly principal: string | null;
  readonly escura: string | null;
}

export const CORES_PADRAO = { principal: '#1D5FD1', escura: '#0A1730' } as const;
export const CONTRASTE_MIN_PRINCIPAL = 4.5;
export const CONTRASTE_MIN_ESCURA = 7;

/** Variáveis CSS que esta função pode definir (para limpar ao voltar ao padrão). */
export const VARIAVEIS_CORES = [
  '--color-primary',
  '--color-primary-hover',
  '--color-primary-active',
  '--color-primary-soft',
  '--color-on-primary',
  '--color-accent',
  '--color-info-border',
  '--focus-ring',
  '--color-navy-950',
  '--color-navy-900',
  '--color-navy-800',
  '--color-navy-700',
  '--color-navy-600',
] as const;

export type VariavelCor = (typeof VARIAVEIS_CORES)[number];

/** "#1d5fd1", "1D5FD1" → "#1D5FD1"; qualquer outra coisa → null. */
export function normalizarHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  let t = v.trim().toUpperCase();
  if (t !== '' && !t.startsWith('#')) t = '#' + t;
  return /^#[0-9A-F]{6}$/.test(t) ? t : null;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex([r, g, b]: readonly number[]): string {
  return '#' + [r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Mistura `cor` com `outra` (0 = só cor, 1 = só outra). */
export function misturar(cor: string, outra: string, peso: number): string {
  const a = rgb(cor);
  const b = rgb(outra);
  return hex(a.map((c, i) => c + (b[i] - c) * peso));
}

function canal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminancia(cor: string): number {
  const [r, g, b] = rgb(cor);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Razão de contraste WCAG com o branco (1 a 21). */
export function contrasteComBranco(cor: string): number {
  return 1.05 / (luminancia(cor) + 0.05);
}

/** Mensagem de erro para a cor, ou null se estiver boa. */
export function problemaCor(qual: 'principal' | 'escura', cor: string | null): string | null {
  if (cor === null) return null;
  const c = normalizarHex(cor);
  if (!c) return 'Use o formato #RRGGBB.';
  const min = qual === 'principal' ? CONTRASTE_MIN_PRINCIPAL : CONTRASTE_MIN_ESCURA;
  if (contrasteComBranco(c) >= min) return null;
  return qual === 'principal'
    ? 'Clara demais: links e botões ficariam difíceis de ler. Escolha um tom mais escuro.'
    : 'Precisa ser bem escura: é usada nos títulos e no menu. Escolha um tom mais fechado.';
}

/** Paleta completa (variável → valor) derivada das duas cores; só as cores escolhidas entram. */
export function paletaDasCores(cores: CoresSistema): Partial<Record<VariavelCor, string>> {
  const out: Partial<Record<VariavelCor, string>> = {};
  const p = normalizarHex(cores.principal);
  if (p) {
    const [r, g, b] = rgb(p);
    out['--color-primary'] = p;
    out['--color-primary-hover'] = misturar(p, '#000000', 0.14);
    out['--color-primary-active'] = misturar(p, '#000000', 0.28);
    out['--color-primary-soft'] = misturar(p, '#FFFFFF', 0.9);
    out['--color-on-primary'] = '#FFFFFF';
    out['--color-accent'] = misturar(p, '#FFFFFF', 0.25);
    out['--color-info-border'] = misturar(p, '#FFFFFF', 0.75);
    out['--focus-ring'] = `0 0 0 3px rgba(${r}, ${g}, ${b}, 0.35)`;
  }
  const e = normalizarHex(cores.escura);
  if (e) {
    out['--color-navy-950'] = misturar(e, '#000000', 0.45);
    out['--color-navy-900'] = e;
    out['--color-navy-800'] = misturar(e, '#FFFFFF', 0.08);
    out['--color-navy-700'] = misturar(e, '#FFFFFF', 0.18);
    out['--color-navy-600'] = misturar(e, '#FFFFFF', 0.3);
  }
  return out;
}

/**
 * Aplica as cores no documento (estilo inline do <html>, por cima dos tokens).
 * Cor inválida ou sem contraste é ignorada: o sistema nunca fica ilegível por um valor ruim.
 */
export function aplicarCores(cores: CoresSistema, raiz: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement): void {
  if (!raiz) return;
  const seguras: CoresSistema = {
    principal: problemaCor('principal', cores.principal) ? null : cores.principal,
    escura: problemaCor('escura', cores.escura) ? null : cores.escura,
  };
  const paleta = paletaDasCores(seguras);
  for (const v of VARIAVEIS_CORES) {
    const valor = paleta[v];
    if (valor) raiz.style.setProperty(v, valor);
    else raiz.style.removeProperty(v);
  }
}

/** Sugestões prontas (todas passam no contraste; conferido no teste). */
export const PALETAS_SUGERIDAS: readonly { readonly nome: string; readonly principal: string; readonly escura: string }[] = [
  { nome: 'Azul (padrão)', principal: CORES_PADRAO.principal, escura: CORES_PADRAO.escura },
  { nome: 'Verde', principal: '#157347', escura: '#0B2A1C' },
  { nome: 'Petróleo', principal: '#0F6E7A', escura: '#0A2328' },
  { nome: 'Vinho', principal: '#9B1C31', escura: '#2A0A12' },
  { nome: 'Roxo', principal: '#5B3CC4', escura: '#1A1238' },
  { nome: 'Terracota', principal: '#B0440E', escura: '#2B1408' },
  { nome: 'Grafite', principal: '#3F4A5A', escura: '#15191F' },
];
