import {
  CONTRASTE_MIN_ESCURA,
  CONTRASTE_MIN_PRINCIPAL,
  PALETAS_SUGERIDAS,
  VARIAVEIS_CORES,
  aplicarCores,
  contrasteComBranco,
  misturar,
  normalizarHex,
  paletaDasCores,
  problemaCor,
} from './cores-sistema';

describe('cores do sistema', () => {
  it('normaliza hex', () => {
    expect(normalizarHex('#1d5fd1')).toBe('#1D5FD1');
    expect(normalizarHex(' 0b2a1c ')).toBe('#0B2A1C');
    expect(normalizarHex('#123')).toBeNull();
    expect(normalizarHex('red')).toBeNull();
    expect(normalizarHex(null)).toBeNull();
  });

  it('mistura cores', () => {
    expect(misturar('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(misturar('#1D5FD1', '#FFFFFF', 0)).toBe('#1D5FD1');
  });

  it('calcula contraste com o branco', () => {
    expect(contrasteComBranco('#000000')).toBeCloseTo(21, 0);
    expect(contrasteComBranco('#FFFFFF')).toBeCloseTo(1, 5);
    expect(contrasteComBranco('#1D5FD1')).toBeGreaterThan(4.5);
  });

  it('todas as paletas sugeridas passam no contraste', () => {
    for (const p of PALETAS_SUGERIDAS) {
      expect(contrasteComBranco(p.principal), p.nome).toBeGreaterThanOrEqual(CONTRASTE_MIN_PRINCIPAL);
      expect(contrasteComBranco(p.escura), p.nome).toBeGreaterThanOrEqual(CONTRASTE_MIN_ESCURA);
      // O hover e o active escurecem: continuam legíveis.
      const paleta = paletaDasCores({ principal: p.principal, escura: p.escura });
      expect(contrasteComBranco(paleta['--color-primary-active']!), p.nome).toBeGreaterThan(CONTRASTE_MIN_PRINCIPAL);
    }
  });

  it('aponta cor clara demais', () => {
    expect(problemaCor('principal', '#FFD400')).toContain('Clara demais');
    expect(problemaCor('escura', '#1D5FD1')).toContain('bem escura');
    expect(problemaCor('principal', null)).toBeNull();
    expect(problemaCor('principal', 'xyz')).toContain('#RRGGBB');
  });

  it('deriva a paleta só das cores escolhidas', () => {
    const so = paletaDasCores({ principal: '#157347', escura: null });
    expect(so['--color-primary']).toBe('#157347');
    expect(so['--focus-ring']).toBe('0 0 0 3px rgba(21, 115, 71, 0.35)');
    expect(so['--color-navy-900']).toBeUndefined();
  });

  it('aplica no elemento e volta ao padrão', () => {
    const el = document.createElement('div');
    aplicarCores({ principal: '#157347', escura: '#0B2A1C' }, el);
    expect(el.style.getPropertyValue('--color-primary')).toBe('#157347');
    expect(el.style.getPropertyValue('--color-navy-900')).toBe('#0B2A1C');
    aplicarCores({ principal: null, escura: null }, el);
    for (const v of VARIAVEIS_CORES) expect(el.style.getPropertyValue(v)).toBe('');
  });

  it('ignora cor sem contraste ao aplicar', () => {
    const el = document.createElement('div');
    aplicarCores({ principal: '#FFEE00', escura: '#0B2A1C' }, el);
    expect(el.style.getPropertyValue('--color-primary')).toBe('');
    expect(el.style.getPropertyValue('--color-navy-900')).toBe('#0B2A1C');
  });
});
