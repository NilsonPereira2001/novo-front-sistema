import { corpoCertificado, corpoPixConfig, problemaCertificado, toPixConfig, toTeste, urlHttps } from './pix-config-api';

describe('configurações: Pix', () => {
  it('lê sem segredos', () => {
    const c = toPixConfig({ ativo: false, apiUrl: 'https://a', clientSecretDefinido: true, certificado: 'caixa.p12', doAmbiente: ['conta', 1], pendencias: ['Agência'], diaVencimento: 15 });
    expect(c.clientSecretDefinido).toBe(true);
    expect(c.doAmbiente).toEqual(['conta']);
    expect(c.diaVencimento).toBe(15);
    expect(c.tipoConta).toBe('CORRENTE');
    expect(() => toPixConfig(null)).toThrow();
  });

  it('corpo: secret vazio não é enviado como texto', () => {
    const b = corpoPixConfig({ ativo: true, apiUrl: ' https://a ', tokenUrl: '', clientId: 'x', clientSecret: '  ', agencia: '4302', conta: '599459353-9', tipoConta: 'CORRENTE', diaVencimento: 10, retentativa: 'NAO_PERMITE', objeto: 'mensalidade' });
    expect(b['clientSecret']).toBeNull();
    expect(b['apiUrl']).toBe('https://a');
    expect(b['tokenUrl']).toBeNull();
    expect(b['objeto']).toBe('MENSALIDADE');
    expect('id' in b).toBe(false);
  });

  it('certificado e URL', () => {
    expect(problemaCertificado(new File(['x'], 'c.p12'))).toBeNull();
    expect(problemaCertificado(new File(['x'], 'c.pem'))).not.toBeNull();
    expect(corpoCertificado(new File(['x'], 'c.p12'), 's').get('senha')).toBe('s');
    expect(corpoCertificado(new File(['x'], 'c.p12'), '').has('senha')).toBe(false);
    expect(urlHttps('https://x.caixa.gov.br')).toBe(true);
    expect(urlHttps('http://x')).toBe(false);
    expect(urlHttps('')).toBe(true);
    expect(toTeste({ ok: false, mensagem: 'erro' }).mensagem).toBe('erro');
  });
});
