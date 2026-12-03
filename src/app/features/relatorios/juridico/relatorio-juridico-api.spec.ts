import {
  FILTRO_JUR_VAZIO,
  RELATORIOS_JUR,
  definicaoJur,
  errosJur,
  filtroJurDaUrl,
  paramsJur,
  queryJur,
  toOpcoesJur,
} from './relatorio-juridico-api';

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

describe('relatórios jurídicos', () => {
  it('tem os sete tipos em dois grupos', () => {
    expect(RELATORIOS_JUR.length).toBe(7);
    expect(RELATORIOS_JUR.filter((r) => r.grupo === 'Atendimentos').length).toBe(3);
    expect(definicaoJur('carteira')?.campos.includes('periodo')).toBe(false);
  });

  it('lê a URL e ignora valores inválidos', () => {
    const f = filtroJurDaUrl(leitor({ andamento: 'PARADOS', status: ['EM ANDAMENTO', ' ', 'EM ANDAMENTO'], responsaveis: ['4', 'x'], situacao: 'TALVEZ', de: '2026-01-01', ate: 'ontem' }));
    expect(f.andamento).toBe('PARADOS');
    expect(f.status.join()).toBe('EM ANDAMENTO');
    expect(f.responsaveis.join()).toBe('4');
    expect(f.situacao).toBe('');
    expect(f.de).toBe('2026-01-01');
    expect(f.ate).toBe('');
  });

  it('só envia os campos do tipo', () => {
    const f = { ...FILTRO_JUR_VAZIO, andamento: 'ATIVOS', tipos: [1], de: '2026-11-01', areas: ['CÍVEL', 'TRABALHISTA'] };
    const p = paramsJur(f, definicaoJur('processos')!, { pagina: 1 });
    expect(p.get('andamento')).toBe('ATIVOS');
    expect(p.get('tipos')).toBeNull();
    expect(p.getAll('areas')?.join()).toBe('CÍVEL,TRABALHISTA');
    const q = queryJur('atendimentos', f);
    expect(q['tipos']).toBe('1');
    expect(q['andamento']).toBeUndefined();
  });

  it('valida período e número do processo', () => {
    const mov = definicaoJur('movimentacoes')!;
    expect(errosJur({ ...FILTRO_JUR_VAZIO, de: '2026-02-01', ate: '2026-01-01' }, mov).length).toBe(1);
    expect(errosJur({ ...FILTRO_JUR_VAZIO, texto: '12' }, mov).length).toBe(1);
    expect(errosJur({ ...FILTRO_JUR_VAZIO, texto: '0001234' }, mov).length).toBe(0);
    expect(errosJur({ ...FILTRO_JUR_VAZIO, texto: 'maria' }, definicaoJur('processos')!).length).toBe(0);
  });

  it('lê as opções', () => {
    const o = toOpcoesJur({ status: ['EM ANDAMENTO', 3, ''], areas: ['CÍVEL'], responsaveis: [{ id: 1, nome: 'ANA' }, { nome: 'X' }], tipos: [] });
    expect(o.status.length).toBe(1);
    expect(o.responsaveis.length).toBe(1);
    expect(o.colaboradores.length).toBe(0);
  });
});
