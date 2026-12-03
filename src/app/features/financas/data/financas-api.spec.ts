import {
  DadosMovimento,
  corpoConta,
  corpoFornecedor,
  corpoNovoMovimento,
  dividirParcelas,
  errosMovimento,
  filtroDaUrl,
  filtroFluxoDaUrl,
  linhasVisiveis,
  paramsFluxo,
  primeiroNegativo,
  lerValor,
  paramsMovimentos,
  rotuloSituacao,
  toFluxo,
  toMovimento,
  toPaginaMovimentos,
  toResultado,
  valorParaCampo,
} from './financas-api';

function leitor(q: Record<string, string>) {
  return { get: (k: string) => q[k] ?? null };
}

const BASE: DadosMovimento = {
  tipo: 'DESPESA',
  descricao: ' conta de luz ',
  idCategoria: 3,
  idDepartamento: null,
  idFornecedor: 9,
  idConta: 1,
  idContaDestino: 2,
  valor: '1.234,56',
  dataCompetencia: '',
  dataVencimento: '2026-12-10',
  idFormaPagamento: null,
  documento: 'nf 12',
  observacao: '',
  repeticao: 'NENHUMA',
  quantidade: 2,
  pago: false,
  dataPagamento: '2026-12-01',
};

const MOV = {
  id: 7,
  tipo: 'DESPESA',
  descricao: 'ALUGUEL',
  valor: 2500,
  dataVencimento: '2026-12-05',
  situacao: 'ATRASADO',
  parcela: 2,
  totalParcelas: 12,
  grupo: 'abc',
};

describe('finanças · valores', () => {
  it('lê reais em vários formatos', () => {
    expect(lerValor('1.234,56')).toBe(1234.56);
    expect(lerValor('R$ 10')).toBe(10);
    expect(lerValor('1234.5')).toBe(1234.5);
    expect(lerValor('1.000')).toBe(1000);
    expect(lerValor('12,345')).toBeNull();
    expect(lerValor('abc')).toBeNull();
    expect(lerValor('')).toBeNull();
    expect(valorParaCampo(1234.5)).toBe('1.234,50');
  });

  it('divide parcelas como o servidor (centavos na última)', () => {
    expect(dividirParcelas(100, 3)).toEqual([33.33, 33.33, 33.34]);
    expect(dividirParcelas(0.05, 2)).toEqual([0.02, 0.03]);
    expect(dividirParcelas(10, 1)).toEqual([10]);
    expect(dividirParcelas(1000, 4).reduce((a, b) => a + b, 0)).toBe(1000);
  });
});

describe('finanças · corpo do lançamento', () => {
  it('nova despesa: maiúsculas, valor numérico, sem id', () => {
    const c = corpoNovoMovimento(BASE);
    expect(c['descricao']).toBe('CONTA DE LUZ');
    expect(c['documento']).toBe('NF 12');
    expect(c['valor']).toBe(1234.56);
    expect(c['idContaDestino']).toBeNull();
    expect(c['pago']).toBe(false);
    expect(c['dataPagamento']).toBeNull();
    expect('id' in c).toBe(false);
  });

  it('parcelado manda quantidade e nunca "pago"', () => {
    const c = corpoNovoMovimento({ ...BASE, repeticao: 'PARCELADO', quantidade: 6, pago: true });
    expect(c['repeticao']).toBe('PARCELADO');
    expect(c['quantidade']).toBe(6);
    expect(c['pago']).toBe(false);
  });

  it('transferência: só contas, valor e data; sempre quitada', () => {
    const c = corpoNovoMovimento({ ...BASE, tipo: 'TRANSFERENCIA', descricao: '' });
    expect(c['idCategoria']).toBeNull();
    expect(c['idFornecedor']).toBeNull();
    expect(c['idContaDestino']).toBe(2);
    expect(c['pago']).toBe(true);
    expect(c['dataPagamento']).toBe('2026-12-10');
    expect(c['descricao']).toBeNull();
  });

  it('valida antes de enviar', () => {
    const hoje = '2026-12-03';
    expect(errosMovimento(BASE, hoje, true).length).toBe(0);
    expect(errosMovimento({ ...BASE, valor: '0' }, hoje, true)).toContain('Informe um valor maior que zero.');
    expect(errosMovimento({ ...BASE, idCategoria: null }, hoje, true)).toContain('Escolha a categoria.');
    expect(errosMovimento({ ...BASE, repeticao: 'MENSAL', quantidade: 1 }, hoje, true)).toContain('Quantidade de parcelas/meses: de 2 a 120.');
    expect(errosMovimento({ ...BASE, pago: true, dataPagamento: '2026-12-09' }, hoje, true)).toContain('A data do pagamento não pode ser futura.');
    expect(errosMovimento({ ...BASE, tipo: 'TRANSFERENCIA', idContaDestino: 1 }, hoje, true)).toContain('Origem e destino precisam ser contas diferentes.');
    expect(errosMovimento({ ...BASE, tipo: 'TRANSFERENCIA' }, hoje, true)).toContain('A transferência não pode ter data futura.');
  });
});

describe('finanças · cadastros', () => {
  it('conta: saldo negativo e caixa sem banco', () => {
    const c = corpoConta({ nome: 'caixa', tipo: 'CAIXA', idBanco: 5, agencia: '1', numero: '2', saldoInicial: '-1.000,50', dataSaldoInicial: '2026-01-01', recebeAssociados: false, ativa: true });
    expect(c['nome']).toBe('CAIXA');
    expect(c['saldoInicial']).toBe(-1000.5);
    expect(c['idBanco']).toBeNull();
    expect(c['agencia']).toBeNull();
  });

  it('fornecedor: só dígitos no documento e telefone', () => {
    const f = corpoFornecedor({ nome: 'cemig', documento: '17.155.730/0001-64', telefone: '(31) 3333-4444', email: 'A@B.COM', chavePix: '', observacao: '', ativo: true });
    expect(f['documento']).toBe('17155730000164');
    expect(f['telefone']).toBe('3133334444');
    expect(f['email']).toBe('a@b.com');
    expect(f['chavePix']).toBeNull();
  });
});

describe('finanças · leitura', () => {
  it('lançamento e rótulo da situação', () => {
    const m = toMovimento(MOV);
    expect(m.situacao).toBe('ATRASADO');
    expect(m.parcela).toBe(2);
    expect(rotuloSituacao({ situacao: 'PAGO', tipo: 'RECEITA' })).toBe('Recebido');
    expect(rotuloSituacao({ situacao: 'PAGO', tipo: 'DESPESA' })).toBe('Pago');
    expect(rotuloSituacao({ situacao: 'ABERTO', tipo: 'DESPESA' })).toBe('Em aberto');
  });

  it('página com resumo; rejeita formato errado', () => {
    const p = toPaginaMovimentos({ itens: [MOV], total: 1, pagina: 0, tamanho: 25, resumo: { quantidade: 1, total: 2500, pago: 0, aberto: 0, atrasado: 2500 } });
    expect(p.itens.length).toBe(1);
    expect(p.resumo.atrasado).toBe(2500);
    let erro = false;
    try {
      toPaginaMovimentos({ itens: 'x' });
    } catch {
      erro = true;
    }
    expect(erro).toBe(true);
  });

  it('resultado sempre com 12 meses', () => {
    const r = toResultado({ ano: 2026, regime: 'COMPETENCIA', receitas: [{ idCategoria: null, nome: 'ASSOC', tipo: 'RECEITA', nivel: 0, valores: [1, 2], total: 3 }], despesas: [], totalReceitas: [1, 2], totalDespesas: [], resultado: [1, 2] });
    expect(r.regime).toBe('COMPETENCIA');
    expect(r.receitas[0].valores.length).toBe(12);
    expect(r.totalDespesas.length).toBe(12);
  });
});

describe('finanças · filtros', () => {
  it('lista: lê a URL e monta os parâmetros', () => {
    const f = filtroDaUrl(leitor({ tipo: 'despesa', situacao: 'atrasado', categoria: '4', conta: 'x', de: '2026-01-01', ate: 'ontem', busca: ' luz ' }));
    expect(f.aba).toBe('DESPESA');
    expect(f.situacao).toBe('ATRASADO');
    expect(f.categoria).toBe(4);
    expect(f.conta).toBeNull();
    expect(f.ate).toBe('');
    const p = paramsMovimentos(f, { pagina: 0 });
    expect(p.get('tipo')).toBe('DESPESA');
    expect(p.get('categorias')).toBe('4');
    expect(p.get('data')).toBe('VENCIMENTO');
    expect(p.get('texto')).toBe('luz');
    expect(p.get('pagina')).toBe('0');
  });

  it('fluxo: mês vira o dia 1; formato inválido é ignorado', () => {
    const f = filtroFluxoDaUrl(leitor({ de: '2026-01', ate: '2026-06-15', conta: '2' }));
    expect(f.agrupar).toBe('MES');
    expect(f.ate).toBe('');
    const p = paramsFluxo(f);
    expect(p.get('de')).toBe('2026-01-01');
    expect(p.get('contas')).toBe('2');
    expect(filtroFluxoDaUrl(leitor({ agrupar: 'dia', de: '2026-01' })).de).toBe('');
  });

  it('fluxo: aponta o primeiro mês futuro com saldo negativo', () => {
    const fx = toFluxo({
      de: '2026-11-01', ate: '2027-01-31', agrupar: 'MES', saldoInicial: 100,
      periodos: [
        { inicio: '2026-11-01', rotulo: 'Nov/26', futuro: false, saldoProjetado: -5, saldoRealizado: -5 },
        { inicio: '2026-12-01', rotulo: 'Dez/26', futuro: true, saldoProjetado: 10 },
        { inicio: '2027-01-01', rotulo: 'Jan/27', futuro: true, saldoProjetado: -20 },
      ],
    });
    expect(primeiroNegativo(fx)).toBe('Jan/27');
  });

  it('resultado: subcategorias só com a principal aberta', () => {
    const l = [
      { idCategoria: 1, nome: 'PESSOAL', tipo: 'DESPESA' as const, nivel: 0, valores: [], total: 0 },
      { idCategoria: 2, nome: 'SALÁRIOS', tipo: 'DESPESA' as const, nivel: 1, valores: [], total: 0 },
      { idCategoria: 3, nome: 'OCUPAÇÃO', tipo: 'DESPESA' as const, nivel: 0, valores: [], total: 0 },
    ];
    expect(linhasVisiveis(l, new Set()).length).toBe(2);
    expect(linhasVisiveis(l, new Set([1])).length).toBe(3);
  });
});
