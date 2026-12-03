import {
  FILTRO_FIN_VAZIO,
  RELATORIOS,
  definicao,
  errosFin,
  faltando,
  filtroFinDaUrl,
  formatarValor,
  paramsFin,
  queryFin,
  rotuloLancamento,
  toAssociados,
  toOpcoesFin,
  toPrevia,
} from './relatorio-financeiro-api';

function leitor(q: Record<string, string | string[]>) {
  return {
    get: (k: string) => {
      const v = q[k];
      return v === undefined ? null : Array.isArray(v) ? v[0] : v;
    },
    getAll: (k: string) => {
      const v = q[k];
      return v === undefined ? [] : Array.isArray(v) ? v : [v];
    },
  };
}

describe('relatórios financeiros: tipos e filtros', () => {
  it('tem os oito tipos, cada um com definição', () => {
    expect(RELATORIOS.length).toBe(8);
    expect(definicao('extrato')?.obrigatorios.join()).toBe('associado');
    expect(definicao('xyz')).toBeNull();
  });

  it('lê a URL e ignora valores inválidos', () => {
    const f = filtroFinDaUrl(leitor({
      lancamento: '12', ano: '1500', situacao: 'PAGO', convenios: ['3', 'x', '3'], de: '2026-01-01', ate: '31/01/2026',
      situacaoAssociado: 'RESTRICAO', adesao: 'TALVEZ', minimoDebitos: '0', texto: ' ana ',
    }));
    expect(f.lancamento).toBe(12);
    expect(f.ano).toBeNull();
    expect(f.situacao).toBe('PAGO');
    expect(f.convenios.join()).toBe('3');
    expect(f.de).toBe('2026-01-01');
    expect(f.ate).toBe('');
    expect(f.situacaoAssociado).toBe('RESTRICAO');
    expect(f.adesao).toBe('');
    expect(f.minimoDebitos).toBeNull();
    expect(f.texto).toBe('ana');
  });

  it('só envia os campos que o tipo usa', () => {
    const f = { ...FILTRO_FIN_VAZIO, lancamento: 7, ano: 2026, convenios: [1, 2], texto: 'x', de: '2026-01-01' };
    const p = paramsFin(f, definicao('lancamento')!, { pagina: 0 });
    expect(p.get('lancamento')).toBe('7');
    expect(p.get('ano')).toBeNull();
    expect(p.get('de')).toBeNull();
    expect(p.getAll('convenios')?.join()).toBe('1,2');
    expect(p.get('pagina')).toBe('0');
    const q = queryFin('lancamentos', f);
    expect(q['tipo']).toBe('lancamentos');
    expect(q['ano']).toBe('2026');
    expect(q['lancamento']).toBeUndefined();
  });

  it('obrigatórios e período', () => {
    const d = definicao('extrato')!;
    expect(faltando(FILTRO_FIN_VAZIO, d).join()).toBe('associado');
    expect(errosFin({ ...FILTRO_FIN_VAZIO, associado: 5, de: '2026-02-01', ate: '2026-01-01' }, d).length).toBe(1);
    expect(errosFin({ ...FILTRO_FIN_VAZIO, associado: 5 }, d).length).toBe(0);
  });
});

describe('relatórios financeiros: respostas', () => {
  it('opções e busca de associado', () => {
    const o = toOpcoesFin({ lancamentos: [{ id: 1, nsa: 40, dataGeracao: '2026-11-05T10:00:00Z', fechado: true }, { nsa: 1 }], convenios: [{ id: 2, nome: 'UNIMED' }], formasPagamento: [] });
    expect(o.lancamentos.length).toBe(1);
    expect(rotuloLancamento(o.lancamentos[0])).toBe('NSA 40 · 05/11/2026 · fechado');
    expect(o.convenios[0].nome).toBe('UNIMED');
    const a = toAssociados([{ id: 3, nome: 'ANA', cpf: '***.982.247-**' }, { nome: 'sem id' }]);
    expect(a.length).toBe(1);
    expect(a[0].cpf).toBe('***.982.247-**');
  });

  it('prévia e formatação', () => {
    const p = toPrevia({
      titulo: 'Recebimentos', total: 2, pagina: 0, tamanho: 25, filtros: ['pagos de 01/11/2026 a 30/11/2026'], totais: ['Total recebido: R$ 150,00'],
      colunas: [{ key: 'pagoEm', titulo: 'Pago em', tipo: 'DATA' }, { key: 'valor', titulo: 'Valor', tipo: 'MOEDA' }, { key: 'x', titulo: 'X', tipo: '??' }],
      linhas: [['2026-11-03', 100, true], ['2026-11-04', 50.5, 'a']],
    });
    expect(p.colunas[2].tipo).toBe('TEXTO');
    expect(p.linhas[0][2]).toBeNull();
    expect(formatarValor(p.linhas[0][0], 'DATA')).toBe('03/11/2026');
    expect(formatarValor(1234.5, 'MOEDA').replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(formatarValor(47.6, 'PERCENTUAL')).toBe('47,6%');
    expect(formatarValor(null, 'MOEDA')).toBe('');
    let erro = false;
    try { toPrevia({ titulo: 'x' }); } catch { erro = true; }
    expect(erro).toBe(true);
  });
});
