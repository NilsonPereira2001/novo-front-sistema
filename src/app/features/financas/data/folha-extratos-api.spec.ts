import { filtroExtratoDaUrl, paramsExtrato, problemaArquivo, toLinha, toPaginaExtrato } from './extratos-api';
import { corpoLancamento, corpoRubrica, nomeCompetencia, proximaCompetencia, rotuloPagamento, toFolha } from './folha-api';

function leitor(q: Record<string, string>) {
  return { get: (k: string) => q[k] ?? null };
}

describe('folha · regras de tela', () => {
  it('nome da competência', () => {
    expect(nomeCompetencia(2026, 3)).toBe('Março de 2026');
  });

  it('sugere o mês atual ou o seguinte à última folha', () => {
    const hoje = new Date(2026, 11, 3);
    expect(proximaCompetencia([], hoje)).toEqual({ ano: 2026, mes: 12 });
    expect(proximaCompetencia([{ ano: 2026, mes: 12 }, { ano: 2026, mes: 11 }], hoje)).toEqual({ ano: 2027, mes: 1 });
  });

  it('lançamento: valor numérico e detalhe em maiúsculas', () => {
    const c = corpoLancamento(3, ' plantão ', '1.250,00');
    expect(c['valor']).toBe(1250);
    expect(c['descricao']).toBe('PLANTÃO');
    expect(corpoLancamento(3, '  ', '10')['descricao']).toBeNull();
  });

  it('rubrica: "recolher" só vale para desconto', () => {
    expect(corpoRubrica('bônus', 'PROVENTO', true, true)['recolher']).toBe(false);
    expect(corpoRubrica('inss', 'DESCONTO', true, true)['recolher']).toBe(true);
  });

  it('lê a folha com itens e lançamentos', () => {
    const f = toFolha({
      resumo: { id: 1, ano: 2026, mes: 11, status: 'FECHADA', colaboradores: 1, proventos: 3200, descontos: 300, liquido: 2900, aRecolher: 250, pagos: 0 },
      itens: [{ id: 5, idFuncionario: 9, nome: 'ANA', salarioBase: 3000, proventos: 3200, descontos: 300, liquido: 2900, situacaoPagamento: 'ABERTO',
        lancamentos: [{ id: 1, idRubrica: 2, rubrica: 'GRATIFICAÇÃO', tipo: 'PROVENTO', valor: 200 }, { id: 2, idRubrica: 3, rubrica: 'INSS', tipo: 'DESCONTO', recolher: true, valor: 250 }] }],
      porRubrica: [],
    });
    expect(f.resumo.status).toBe('FECHADA');
    expect(f.itens[0].lancamentos.length).toBe(2);
    expect(f.itens[0].lancamentos[1].recolher).toBe(true);
    expect(rotuloPagamento(f.itens[0].situacaoPagamento)).toBe('A pagar');
    expect(rotuloPagamento(null)).toBe('—');
  });
});

describe('extratos', () => {
  it('confere o arquivo antes de enviar', () => {
    expect(problemaArquivo({ name: 'extrato.OFX', size: 100 })).toBeNull();
    expect(problemaArquivo({ name: 'extrato.pdf', size: 100 })).toBe('Envie um arquivo OFX ou CSV.');
    expect(problemaArquivo({ name: 'a.csv', size: 6 * 1024 * 1024 })).toBe('O arquivo passa de 5 MB.');
  });

  it('filtro padrão: pendentes; "TODOS" tira o filtro', () => {
    expect(filtroExtratoDaUrl(leitor({})).status).toBe('PENDENTE');
    expect(filtroExtratoDaUrl(leitor({ status: 'todos' })).status).toBe('');
    const f = filtroExtratoDaUrl(leitor({ conta: '3', lote: 'EXT-1', de: 'x' }));
    expect(f.de).toBe('');
    const p = paramsExtrato(f, 0, 50);
    expect(p.get('conta')).toBe('3');
    expect(p.get('lote')).toBe('EXT-1');
    expect(p.get('status')).toBe('PENDENTE');
  });

  it('lê linhas com sugestões', () => {
    const l = toLinha({ id: 1, idConta: 2, conta: 'BB', data: '2026-11-05', valor: -150.25, descricao: 'ENERGIA', status: 'PENDENTE', lote: 'L',
      sugestoes: [{ idMovimento: 9, descricao: 'CONTA DE LUZ', valor: 150.25, situacao: 'ABERTO', pontos: 90 }, { sem: 'id' }] });
    expect(l.sugestoes.length).toBe(1);
    expect(l.valor).toBe(-150.25);
    const p = toPaginaExtrato({ itens: [], total: 0, contagem: { pendentes: 3, creditosPendentes: 10, debitosPendentes: 5 } });
    expect(p.pendentes).toBe(3);
  });
});
