import {
  CONVENIADAS_API,
  agruparPorFuncionario,
  cnpjValido,
  corpoEmpresa,
  dia,
  formatarCnpj,
  hoje,
  mascaraCnpj,
  nomeCompetencia,
  paramsFaturas,
  seloFatura,
  toEmpresa,
  toFatura,
  toFuncionarios,
  toGeracao,
  toPaginaEmpresas,
  toPaginaFaturas,
  toPendencia,
  tomSituacao,
  valorDoFormulario,
} from './conveniadas-api';

describe('conveniadas: API', () => {
  it('caminhos', () => {
    expect(CONVENIADAS_API.funcionarios(3)).toBe('/conveniadas/empresas/3/funcionarios');
    expect(CONVENIADAS_API.desvincular(9)).toBe('/conveniadas/funcionarios/9/desvincular');
    expect(CONVENIADAS_API.item(5, 7)).toBe('/conveniadas/faturas/5/itens/7');
  });

  it('CNPJ: máscara, formatação e validação', () => {
    expect(mascaraCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(mascaraCnpj('11222')).toBe('11.222');
    expect(formatarCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatarCnpj('123')).toBe('123');
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11.222.333/0001-82')).toBe(false);
    expect(cnpjValido('00000000000000')).toBe(false);
  });

  it('competência e datas locais', () => {
    expect(nomeCompetencia('2027-01-01')).toBe('janeiro de 2027');
    expect(nomeCompetencia(null)).toBe('—');
    const d = dia('2027-02-28')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 1, 28]);
    expect(hoje(new Date(2027, 0, 5))).toBe('2027-01-05');
  });

  it('lê a lista de empresas', () => {
    const p = toPaginaEmpresas({
      itens: [{ id: 1, razaoSocial: 'ACME LTDA', cnpj: '11222333000181', situacao: 'ATIVA', funcionarios: 12, faturasAbertas: 1, valorEmAberto: 960 }],
      total: 1,
    });
    expect(p.total).toBe(1);
    expect(p.itens[0]).toEqual(jasmineLike({ id: 1, situacao: 'ATIVA', funcionarios: 12, valorEmAberto: 960 }));
    expect(() => toPaginaEmpresas([])).toThrow();
  });

  it('corpo da empresa: maiúsculas, dígitos, sem id, fim nulo se indeterminado', () => {
    const v = { ...valorDoFormulario(null), razaoSocial: ' acme  ltda ', cnpj: '11.222.333/0001-81', dataInicio: '2026-01-01', dataFim: '2027-01-01', emailResponsavel: ' RH@ACME.COM ', telefoneResponsavel: '(82) 99999-0000' };
    const c = corpoEmpresa(v);
    expect(c['razaoSocial']).toBe('ACME LTDA');
    expect(c['cnpj']).toBe('11222333000181');
    expect(c['dataFim']).toBeNull();
    expect(c['fimIndeterminado']).toBe(true);
    expect(c['emailResponsavel']).toBe('rh@acme.com');
    expect(c['telefoneResponsavel']).toBe('82999990000');
    expect(c['cpfResponsavel']).toBeNull();
    expect('id' in c).toBe(false);
    const fim = corpoEmpresa({ ...v, fimIndeterminado: false });
    expect(fim['dataFim']).toBe('2027-01-01');
  });

  it('formulário a partir da empresa: CPF do responsável não volta (vem mascarado)', () => {
    const e = toEmpresa({ id: 1, razaoSocial: 'ACME', cnpj: '11222333000181', cpfResponsavel: '***.456.789-**', diaVencimento: 15, fimIndeterminado: false, dataFim: '2027-12-31' });
    const v = valorDoFormulario(e);
    expect(v.cnpj).toBe('11.222.333/0001-81');
    expect(v.cpfResponsavel).toBe('');
    expect(v.diaVencimento).toBe(15);
    expect(v.fimIndeterminado).toBe(false);
  });

  it('funcionários e tom da situação', () => {
    const f = toFuncionarios([{ idAssociado: 4, idPessoa: 40, nome: 'ANA', cpf: '***.456.789-**', situacao: 'ATIVO' }]);
    expect(f[0].idAssociado).toBe(4);
    expect(tomSituacao('ATIVO')).toBe('success');
    expect(tomSituacao('INADIMPLENTE')).toBe('danger');
    expect(tomSituacao(null)).toBe('neutral');
    expect(() => toFuncionarios([{ nome: 'sem id' }])).toThrow();
  });

  it('faturas: lista, selo e parâmetros', () => {
    const p = toPaginaFaturas({ itens: [{ id: 9, idEmpresa: 1, empresa: 'ACME', status: 'ABERTA', vencida: true, valorTotal: 310.5, funcionarios: 2 }], total: 1 });
    expect(seloFatura(p.itens[0])).toEqual({ rotulo: 'Vencida', tom: 'danger' });
    expect(seloFatura({ status: 'PAGA', vencida: false }).rotulo).toBe('Paga');
    expect(seloFatura({ status: 'ABERTA', vencida: false }).rotulo).toBe('Em aberto');
    const q = paramsFaturas({ empresa: 3, status: 'VENCIDA', competencia: '2027-01' }, 1, 20);
    expect(q.get('empresa')).toBe('3');
    expect(q.get('competencia')).toBe('2027-01-01');
    expect(paramsFaturas({}, 0, 20).has('status')).toBe(false);
  });

  it('detalhe da fatura agrupado por funcionário', () => {
    const f = toFatura({
      resumo: { id: 9, idEmpresa: 1, empresa: 'ACME', status: 'ABERTA', valorTotal: 310.5, funcionarios: 2 },
      itens: [
        { id: 1, idAssociado: 4, nome: 'ANA', descricao: 'MENSALIDADE', valor: 80 },
        { id: 2, idAssociado: 4, nome: 'ANA', descricao: 'PLANO', valor: 150.5 },
        { id: 3, idAssociado: 5, nome: 'BIA', descricao: 'MENSALIDADE', valor: 80 },
      ],
    });
    const g = agruparPorFuncionario(f.itens);
    expect(g.length).toBe(2);
    expect(g[0].nome).toBe('ANA');
    expect(g[0].total).toBe(230.5);
    expect(g[1].itens.length).toBe(1);
  });

  it('geração e pendência', () => {
    expect(toGeracao({ nsa: 42, faturasCriadas: 1, debitosFaturados: 3, valorFaturado: 310.5 }).debitosEmpresaInativa).toBe(0);
    expect(toPendencia({ idLancamento: 1, nsa: 42, debitos: 2, valor: 160 }).debitos).toBe(2);
  });
});

/** Confere só as chaves informadas. */
function jasmineLike(parcial: Record<string, unknown>) {
  return {
    asymmetricMatch: (v: Record<string, unknown>) => Object.entries(parcial).every(([k, x]) => v[k] === x),
    toString: () => JSON.stringify(parcial),
  };
}
