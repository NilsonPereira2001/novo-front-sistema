import { aplicarMarca, lerMarca, lerSituacao, normalizarApiUrl } from './configuracao-inicial';

const BASE = {
  systemName: 'Gestão de Associados',
  systemTagline: 'x',
  terminologia: { membro: 'Associado', membros: 'Associados' },
  tenant: { name: 'Sua Instituição', logoUrl: null },
  platform: { name: 'WorkTec', logoUrl: 'b.png', siteUrl: null },
};

describe('configuração inicial', () => {
  it('normaliza o endereço da API', () => {
    expect(normalizarApiUrl('https://api.x.com.br/')).toBe('https://api.x.com.br');
    expect(normalizarApiUrl('/backend')).toBe('/backend');
    expect(normalizarApiUrl('')).toBeNull();
    expect(normalizarApiUrl('//evil.com')).toBeNull();
    expect(normalizarApiUrl('javascript:alert(1)')).toBeNull();
    expect(normalizarApiUrl(42)).toBeNull();
  });

  it('aplica nome, logo e termos da empresa', () => {
    const m = lerMarca({ nome: 'ACME', sigla: 'AC', membro: 'Afiliado', membros: 'Afiliados', logo: '/sistema/marca/logo?v=1' });
    expect(m).not.toBeNull();
    const b = aplicarMarca(BASE, m!, 'https://api.x.com');
    expect(b.tenant.name).toBe('ACME');
    expect(b.tenant.logoUrl).toBe('https://api.x.com/sistema/marca/logo?v=1');
    expect(b.terminologia.membros).toBe('Afiliados');
    expect(b.systemName).toBe('Gestão de Afiliados');
    expect(b.platform.name).toBe('WorkTec');
  });

  it('ignora logo de outro site e campos vazios', () => {
    const m = lerMarca({ nome: '  ', logo: 'https://evil.com/x.png' })!;
    const b = aplicarMarca(BASE, m, '/backend');
    expect(b.tenant.name).toBe('Sua Instituição');
    expect(b.tenant.logoUrl).toBeNull();
    expect(b.systemName).toBe('Gestão de Associados');
  });

  it('lê as cores da marca e descarta valores inválidos', () => {
    const ok = lerMarca({ corPrincipal: '#157347', corEscura: '0b2a1c' })!;
    expect(ok.corPrincipal).toBe('#157347');
    expect(ok.corEscura).toBe('#0B2A1C');
    const m = lerMarca({ corPrincipal: 'red', corEscura: 'url(x)' })!;
    expect(m.corPrincipal).toBeNull();
    expect(m.corEscura).toBeNull();
  });

  it('lê a situação', () => {
    expect(lerSituacao({ situacao: 'BLOQUEADA', mensagem: 'Fale com o suporte' })).toEqual({ situacao: 'BLOQUEADA', mensagem: 'Fale com o suporte' });
    expect(lerSituacao({ situacao: 'OUTRA' })).toBeNull();
    expect(lerSituacao(null)).toBeNull();
  });
});
