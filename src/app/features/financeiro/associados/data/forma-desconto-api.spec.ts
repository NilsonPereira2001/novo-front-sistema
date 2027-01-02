import { formaDescontoUrl, seloCobrancaPix, seloOptante, seloPix, toFormaDesconto } from './forma-desconto-api';

describe('ficha financeira: forma de desconto', () => {
  it('lê pix e débito em conta', () => {
    const f = toFormaDesconto({
      formaPagamento: 'DÉBITO EM CONTA', debitoEmConta: true,
      pix: { disponivel: false, status: null, ultimaCobranca: null },
      debitoConta: { agencia: '4302', contaFinal: '3539', formato: 'NOVO', optante: 'NAO_CADASTRADO', optanteDetalhe: 'x',
        ultimoRetorno: { codigo: '60', descricao: 'Conta a debitar inexistente', valor: 10, situacao: 'RECUSADO' }, recusadosNoAno: 1,
        historicoOptante: [{ data: '2027-01-05', movimento: 'INCLUSAO' }, 3] },
    });
    expect(f.debitoEmConta).toBe(true);
    expect(f.debito.formato).toBe('NOVO');
    expect(f.debito.ultimoRetorno?.codigo).toBe('60');
    expect(f.debito.historico.length).toBe(1);
    expect(f.pix.status).toBeNull();
    expect(() => toFormaDesconto({ pix: {} })).toThrow();
    expect(formaDescontoUrl(7)).toBe('/financeiro/associados/7/forma-desconto');
  });

  it('selos', () => {
    expect(seloPix('APROVADA').tom).toBe('success');
    expect(seloPix(null).nome).toBe('Não cadastrado');
    expect(seloOptante('NAO_CADASTRADO').tom).toBe('danger');
    expect(seloOptante('QUALQUER').nome).toBe('Sem retorno da Caixa');
    expect(seloCobrancaPix('CONCLUIDA').nome).toBe('paga');
  });
});
