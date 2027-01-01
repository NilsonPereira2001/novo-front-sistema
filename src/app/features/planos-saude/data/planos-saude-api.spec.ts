import {
  FAIXAS_ANS,
  PLANOS_API,
  chavePessoa,
  competenciaParam,
  corpoPlano,
  corpoProduto,
  lacunasFaixas,
  mesAtual,
  problemasFaixas,
  reajustar,
  rotuloFaixa,
  toConferencia,
  toPaginaPlanos,
  toPessoas,
  toPlano,
  toVidas,
  valorNaIdade,
  valorPlanoForm,
  valorProdutoForm,
} from './planos-saude-api';

describe('planos de saúde: API', () => {
  it('caminhos', () => {
    expect(PLANOS_API.reajuste(4)).toBe('/planos-saude/produtos/4/reajuste');
    expect(PLANOS_API.exclusao(9)).toBe('/planos-saude/vidas/9/exclusao');
    expect(PLANOS_API.conferenciaArquivo(2)).toBe('/planos-saude/2/conferencia/arquivo');
  });

  it('faixas da ANS cobrem 0 a 59+ sem sobrepor', () => {
    expect(FAIXAS_ANS.length).toBe(10);
    expect(problemasFaixas(FAIXAS_ANS.map((f) => ({ ...f, valor: 100 })))).toEqual([]);
    expect(lacunasFaixas(FAIXAS_ANS.map((f) => ({ ...f, valor: 100 })))).toEqual([]);
  });

  it('aponta problemas e lacunas nas faixas', () => {
    expect(problemasFaixas([])).toEqual(['Informe ao menos uma faixa etária.']);
    expect(problemasFaixas([{ idadeMinima: 0, idadeMaxima: null, valor: 10 }])[0]).toContain('preencha');
    expect(problemasFaixas([{ idadeMinima: 30, idadeMaxima: 20, valor: 10 }])[0]).toContain('inválida');
    expect(problemasFaixas([{ idadeMinima: 0, idadeMaxima: 18, valor: 1 }, { idadeMinima: 18, idadeMaxima: 30, valor: 2 }])[0]).toContain('sobrepõem');
    expect(lacunasFaixas([{ idadeMinima: 0, idadeMaxima: 18, valor: 1 }, { idadeMinima: 24, idadeMaxima: 130, valor: 2 }])).toEqual(['19–23']);
    expect(lacunasFaixas([{ idadeMinima: 0, idadeMaxima: 58, valor: 1 }])).toEqual(['59 ou mais']);
  });

  it('rótulo, reajuste e valor por idade', () => {
    expect(rotuloFaixa({ idadeMinima: 59, idadeMaxima: 130 })).toBe('59 anos ou mais');
    expect(rotuloFaixa({ idadeMinima: 0, idadeMaxima: 18 })).toBe('0 a 18 anos');
    expect(reajustar(150, 12.5)).toBe(168.75);
    const fx = [{ id: 1, idadeMinima: 0, idadeMaxima: 18, valor: 100 }, { id: 2, idadeMinima: 19, idadeMaxima: 130, valor: 300 }];
    expect(valorNaIdade(fx, 18)).toBe(100);
    expect(valorNaIdade(fx, 19)).toBe(300);
    expect(valorNaIdade(fx, null)).toBeNull();
  });

  it('corpo do plano: maiúsculas, dígitos, vencimento só com desconto, sem id', () => {
    const v = { ...valorPlanoForm(null), nome: ' unimed  maceió ', cnpj: '11.222.333/0001-81', ans: '34.567-8', cobranca: 'DIRETO' as const, email: ' A@B.COM ' };
    const c = corpoPlano(v);
    expect(c['nome']).toBe('UNIMED MACEIÓ');
    expect(c['cnpj']).toBe('11222333000181');
    expect(c['ans']).toBe('345678');
    expect(c['diaVencimento']).toBeNull();
    expect(c['email']).toBe('a@b.com');
    expect('id' in c).toBe(false);
    expect(corpoPlano({ ...v, cobranca: 'DESCONTO' })['diaVencimento']).toBe(10);
  });

  it('produto novo começa com as faixas da ANS; corpo ordena e arredonda', () => {
    const v = valorProdutoForm(null);
    expect(v.faixas.length).toBe(10);
    expect(v.faixas.every((f) => f.valor === null)).toBe(true);
    const c = corpoProduto({ ...v, nome: ' enfermaria ', faixas: [{ idadeMinima: 19, idadeMaxima: 130, valor: 200.005 }, { idadeMinima: 0, idadeMaxima: 18, valor: 99.9 }] });
    expect(c['nome']).toBe('ENFERMARIA');
    expect((c['faixas'] as { idadeMinima: number; valor: number }[]).map((f) => f.idadeMinima)).toEqual([0, 19]);
    expect((c['faixas'] as { valor: number }[])[1].valor).toBe(200.01);
  });

  it('lê lista, plano com produtos, vidas, pessoas e conferência', () => {
    const l = toPaginaPlanos({ itens: [{ id: 1, nome: 'UNIMED', cobranca: 'DESCONTO', ativo: true, produtos: 2, vidas: 30, valorMensal: 9000 }], total: 1 });
    expect(l.itens[0].cobranca).toBe('DESCONTO');
    const p = toPlano({ id: 1, nome: 'UNIMED', cobranca: 'DIRETO', tipoEmpresa: 'ADMINISTRADORA', produtos: [{ id: 3, nome: 'ENF', faixas: [{ id: 9, idadeMinima: 0, idadeMaxima: 130, valor: 99 }] }] });
    expect(p.produtos).toBe(1);
    expect(p.produtosLista[0].faixas[0].valor).toBe(99);
    expect(p.tipoEmpresa).toBe('ADMINISTRADORA');
    const v = toVidas([{ id: 5, nome: 'ANA', vinculo: 'DEPENDENTE', idProduto: 3, idPlano: 1, ativo: true, valorAtual: 99 }]);
    expect(v[0].vinculo).toBe('DEPENDENTE');
    const pe = toPessoas([{ idAssociado: 1, nome: 'ANA', vinculo: 'TITULAR' }, { idAssociado: 1, idDependente: 7, nome: 'BIA', vinculo: 'DEPENDENTE' }]);
    expect(chavePessoa(pe[0])).toBe('1:t');
    expect(chavePessoa(pe[1])).toBe('1:7');
    const c = toConferencia({ cobranca: 'DESCONTO', competencia: '2027-01-01', vidas: 1, total: 99, descontado: 99, linhas: [{ nome: 'ANA', valor: 99 }] });
    expect(c.linhas[0].valor).toBe(99);
    expect(c.idContaPagar).toBeNull();
  });

  it('competência', () => {
    expect(competenciaParam('2027-01')).toBe('2027-01-01');
    expect(mesAtual(new Date(2027, 0, 15))).toBe('2027-01');
  });
});
