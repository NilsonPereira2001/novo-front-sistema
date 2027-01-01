import {
  PIX_API,
  STATUS_COBRANCA,
  STATUS_RECORRENCIA,
  dataBr,
  paramsLista,
  seloStatus,
  somar,
  toCandidatos,
  toGeracao,
  toPaginaCobrancas,
  toPaginaRecorrencias,
  toPainel,
  toQrCode,
  urlWebhookValida,
} from './pix-api';

describe('pix: API', () => {
  it('caminhos', () => {
    expect(PIX_API.qrCode(4)).toBe('/pix/recorrencias/4/qrcode');
    expect(PIX_API.cancelarCobranca(2)).toBe('/pix/cobrancas/2/cancelar');
  });

  it('painel desligado com pendências', () => {
    const p = toPainel({ ativo: false, operante: false, pendencias: ['PIX_API_URL', 3], webhook: false, diaVencimento: 10, recorrencias: { APROVADA: 2, X: 'a' }, cobrancas: {}, valorPago: 0, valorAberto: 12.5 });
    expect(p.operante).toBe(false);
    expect(p.pendencias).toEqual(['PIX_API_URL']);
    expect(p.recorrencias).toEqual({ APROVADA: 2 });
    expect(p.valorAberto).toBe(12.5);
    expect(p.idCiclo).toBeNull();
    expect(() => toPainel(null)).toThrow();
  });

  it('listas', () => {
    const r = toPaginaRecorrencias({ itens: [{ id: 1, idAssociado: 7, nome: 'FULANO', cpf: '***.456.789-**', status: 'CRIADA', copiaECola: '000201...' }], total: 1 });
    expect(r.itens[0].copiaECola).toBe('000201...');
    expect(r.total).toBe(1);
    const c = toPaginaCobrancas({ itens: [{ id: 2, idAssociado: 7, valor: 50, status: 'CONCLUIDA', debitos: 3 }], total: 1 });
    expect(c.itens[0].valor).toBe(50);
    expect(() => toPaginaCobrancas({ itens: [{ idAssociado: 7 }] })).toThrow();
    expect(() => toPaginaRecorrencias({ total: 0 })).toThrow();
  });

  it('candidatos, QR e geração', () => {
    expect(toCandidatos([{ idAssociado: 3, nome: 'A', recorrencia: 'APROVADA' }])[0].recorrencia).toBe('APROVADA');
    expect(() => toCandidatos({})).toThrow();
    expect(toQrCode({ pngBase64: 'iVBOR', copiaECola: 'x' }).png).toBe('iVBOR');
    expect(() => toQrCode({})).toThrow();
    expect(toGeracao({ criadas: 2, valor: 80, enviadas: 0, vencimento: '2027-02-10' }).criadas).toBe(2);
  });

  it('selos, somas e formatação', () => {
    expect(seloStatus(STATUS_RECORRENCIA, 'APROVADA').tom).toBe('success');
    expect(seloStatus(STATUS_COBRANCA, 'CONCLUIDA').nome).toBe('Paga');
    expect(seloStatus(STATUS_COBRANCA, 'NOVO').nome).toBe('NOVO');
    expect(somar({ CRIADA: 1, ATIVA: 2 }, ['CRIADA', 'ATIVA', 'X'])).toBe(3);
    expect(dataBr('2027-01-10')).toBe('10/01/2027');
    expect(dataBr(null)).toBe('—');
  });

  it('parâmetros e webhook', () => {
    const p = paramsLista({ status: 'ATIVA', filtro: ' ana ' }, 1, 20);
    expect(p.get('status')).toBe('ATIVA');
    expect(p.get('filtro')).toBe('ana');
    expect(paramsLista({ status: '', filtro: '' }, 0, 20).has('status')).toBe(false);
    expect(urlWebhookValida('https://api.associacao.org.br')).toBe(true);
    expect(urlWebhookValida('http://api.associacao.org.br')).toBe(false);
    expect(urlWebhookValida('https://x.org?a=1')).toBe(false);
    expect(urlWebhookValida('lixo')).toBe(false);
  });
});
