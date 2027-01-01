import { RETORNO_API, corpoArquivo, dataBr, problemaArquivo, seloSituacao, toAnalise, toImportado, toItens, toPaginaRetornos } from './retorno-api';

describe('retorno Caixa: API', () => {
  it('caminhos', () => {
    expect(RETORNO_API.itens(3)).toBe('/financeiro/retorno-caixa/3/itens');
  });

  it('análise', () => {
    const a = toAnalise({
      nomeArquivo: 'RET.txt', tipo: 'RETORNO', nsa: 27, dataMovimento: '2027-01-16', convenio: '123456', ambiente: 'PRODUÇÃO',
      convenioConfere: true, acatado: false, jaImportado: false, porSituacao: { PAGO: 2, RECUSADO: 1, X: 'a' }, valorDebitado: 97.5,
      valorNaoDebitado: 30, itens: [{ linha: 2, idDebito: 501, nome: 'JOSÉ', codigo: '00', descricao: 'Débito efetuado', valor: 87.5, situacao: 'PAGO' }],
      optantes: [{ linha: 5, identificacao: '123', agencia: '4302', conta: '•••3539', movimento: 'INCLUSÃO' }], problemas: ['x', 2],
    });
    expect(a.porSituacao).toEqual({ PAGO: 2, RECUSADO: 1 });
    expect(a.itens[0].valor).toBe(87.5);
    expect(a.optantes[0].movimento).toBe('INCLUSÃO');
    expect(a.problemas).toEqual(['x']);
    expect(() => toAnalise({})).toThrow();
    expect(toImportado({ idArquivo: 9, analise: { nsa: 1 } }).idArquivo).toBe(9);
  });

  it('listas', () => {
    expect(toItens([{ linha: 1, situacao: 'RECUSADO', codigo: '05' }])[0].codigo).toBe('05');
    expect(() => toItens({})).toThrow();
    const p = toPaginaRetornos({ itens: [{ id: 1, nome: 'R', nsa: 3, pagos: 2 }], total: 1 });
    expect(p.itens[0].pagos).toBe(2);
    expect(() => toPaginaRetornos({ itens: [{ nome: 'x' }] })).toThrow();
  });

  it('selos e arquivo', () => {
    expect(seloSituacao('PAGO', false).nome).toBe('Vai ficar pago');
    expect(seloSituacao('PAGO', true).nome).toBe('Baixado como pago');
    expect(seloSituacao('NOVO', true).nome).toBe('NOVO');
    expect(problemaArquivo(null)).not.toBeNull();
    expect(problemaArquivo(new File(['A2'], 'RET.TXT'))).toBeNull();
    expect(problemaArquivo(new File(['x'], 'foto.png'))).not.toBeNull();
    expect(problemaArquivo(new File([], 'r.txt'))).toBe('O arquivo está vazio.');
    expect(corpoArquivo(new File(['A2'], 'r.txt')).get('arquivo')).toBeInstanceOf(File);
    expect(dataBr('2027-01-16')).toBe('16/01/2027');
  });
});
