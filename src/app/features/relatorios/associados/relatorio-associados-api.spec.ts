import {
  COLUNAS_PADRAO,
  FILTRO_VAZIO,
  colunasValidas,
  contarFiltros,
  descreverFiltros,
  errosDoFiltro,
  filhasDe,
  filtroDaUrl,
  htmlImpressao,
  nomeDoArquivo,
  paramsDaApi,
  queryDoFiltro,
  toOpcoes,
  toResultado,
  COLUNAS,
} from './relatorio-associados-api';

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

describe('relatório de associados: filtros', () => {
  it('lê a URL e ignora valores inválidos', () => {
    const f = filtroDaUrl(leitor({
      status: ['ativo', ' DESLIGADO ', 'ativo'], unidades: ['3', 'x', '-1', '3'], adesaoDe: '2026-01-01', adesaoAte: '01/02/2026',
      idadeMin: '18', idadeMax: '200', aniversarioMes: '13', dependentes: 'COM', restricao: 'TALVEZ', cidade: ' Maceió ',
    }));
    expect(f.status.join()).toBe('ATIVO,DESLIGADO');
    expect(f.unidades.join()).toBe('3');
    expect(f.adesaoDe).toBe('2026-01-01');
    expect(f.adesaoAte).toBe('');
    expect(f.idadeMin).toBe(18);
    expect(f.idadeMax).toBeNull();
    expect(f.aniversarioMes).toBeNull();
    expect(f.dependentes).toBe('COM');
    expect(f.restricao).toBe('');
    expect(f.cidade).toBe('Maceió');
  });

  it('ida e volta pela URL', () => {
    const f = { ...FILTRO_VAZIO, texto: 'ana', status: ['ATIVO'], unidades: [1, 2], idadeMin: 30, restricao: 'SEM' as const };
    const q = queryDoFiltro(f);
    expect(Array.isArray(q['unidades'])).toBe(true);
    expect(q['status']).toBe('ATIVO');
    expect(q['cidade']).toBeUndefined();
    const volta = filtroDaUrl(leitor(q));
    expect(volta.unidades.join()).toBe('1,2');
    expect(volta.idadeMin).toBe(30);
    expect(volta.restricao).toBe('SEM');
    expect(contarFiltros(f)).toBe(5);
    expect(contarFiltros(FILTRO_VAZIO)).toBe(0);
  });

  it('monta os parâmetros da API com listas repetidas', () => {
    const p = paramsDaApi({ ...FILTRO_VAZIO, status: ['ATIVO', 'DESLIGADO'] }, { pagina: 0, formato: 'csv', colunas: ['nome', 'cpf'] });
    expect(p.getAll('status')?.join()).toBe('ATIVO,DESLIGADO');
    expect(p.getAll('colunas')?.join()).toBe('nome,cpf');
    expect(p.get('pagina')).toBe('0');
    expect(p.get('texto')).toBeNull();
  });

  it('aponta períodos e idades invertidos', () => {
    expect(errosDoFiltro(FILTRO_VAZIO).length).toBe(0);
    const e = errosDoFiltro({ ...FILTRO_VAZIO, adesaoDe: '2026-02-01', adesaoAte: '2026-01-01', idadeMin: 50, idadeMax: 20 });
    expect(e.length).toBe(2);
  });

  it('filtra opções filhas pelos pais escolhidos', () => {
    const itens = [{ id: 1, nome: 'A', pai: 10 }, { id: 2, nome: 'B', pai: 20 }, { id: 3, nome: 'C', pai: null }];
    expect(filhasDe(itens, []).length).toBe(3);
    expect(filhasDe(itens, [20]).map((i) => i.id).join()).toBe('2');
  });

  it('descreve os filtros com os nomes das opções', () => {
    const o = toOpcoes({ status: ['ATIVO'], unidades: [{ id: 2, nome: 'CENTRO' }, { id: null, nome: 'X' }], estados: [] });
    expect(o.unidades.length).toBe(1);
    const d = descreverFiltros({ ...FILTRO_VAZIO, unidades: [2, 9], aniversarioMes: 3, dependentes: 'SEM', idadeMax: 40 }, o);
    expect(d[0]).toBe('Unidade: CENTRO, #9');
    expect(d.includes('Aniversariantes de março')).toBe(true);
    expect(d.includes('Sem dependentes')).toBe(true);
    expect(d.includes('Idade: até 40 anos')).toBe(true);
  });
});

describe('relatório de associados: resultado e saída', () => {
  it('lê o resultado', () => {
    const r = toResultado({
      linhas: [
        { idAssociado: 1, idPessoa: 5, nome: 'ANA', cpf: '52998224725', ultimaAdesao: '2026-03-04', dependentes: 2, telefone: '82999998888' },
        { nome: 'sem id' },
      ],
      total: 41, pagina: 1, tamanho: 25,
      porStatus: [{ nome: 'ATIVO', qtd: 40 }, { nome: null, qtd: 1 }],
      agrupadoPor: 'unidade', grupos: [{ nome: 'CENTRO', qtd: 41 }],
    });
    expect(r.linhas.length).toBe(1);
    expect(r.total).toBe(41);
    expect(r.porStatus[1].nome).toBeNull();
    expect(r.grupos[0].total).toBe(41);
    const l = r.linhas[0];
    expect(COLUNAS.find((c) => c.key === 'cpf')!.valor(l)).toBe('529.982.247-25');
    expect(COLUNAS.find((c) => c.key === 'ultimaAdesao')!.valor(l)).toBe('04/03/2026');
    let erro = false;
    try { toResultado({ total: 1 }); } catch { erro = true; }
    expect(erro).toBe(true);
  });

  it('colunas válidas', () => {
    expect(colunasValidas(['cpf', 'nome', 'xyz']).join()).toBe('nome,cpf');
    expect(colunasValidas([]).join()).toBe(COLUNAS_PADRAO.join());
    expect(colunasValidas(null).length).toBe(COLUNAS_PADRAO.length);
  });

  it('nome do arquivo no cabeçalho', () => {
    expect(nomeDoArquivo('attachment; filename="associados-2026-12-01.xls"')).toBe('associados-2026-12-01.xls');
    expect(nomeDoArquivo(null)).toBeNull();
  });

  it('impressão escapa o conteúdo', () => {
    const r = toResultado({ linhas: [{ idAssociado: 1, nome: '<b>ANA</b> & CIA' }], total: 3 });
    const html = htmlImpressao({
      titulo: 'Relatório', empresa: 'X "Y"', filtros: ['Busca: "<a>"'], colunas: COLUNAS.filter((c) => c.key === 'nome'),
      linhas: r.linhas, total: 3, geradoEm: new Date(2026, 11, 1, 10, 0),
    });
    expect(html.includes('<b>ANA</b>')).toBe(false);
    expect(html.includes('&lt;b&gt;ANA&lt;/b&gt; &amp; CIA')).toBe(true);
    expect(html.includes('X &quot;Y&quot;')).toBe(true);
    expect(html.includes('impressos 1')).toBe(true);
  });
});
