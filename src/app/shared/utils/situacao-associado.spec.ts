import { associadoAtivo, restricaoEfetiva, situacaoAssociado, tomSituacao } from './situacao-associado';

describe('situação do associado (status + restrição)', () => {
  it('sem restrição = ativo', () => {
    expect(situacaoAssociado('ATIVO', null)).toBe('ATIVO');
    expect(situacaoAssociado('INATIVO', '')).toBe('ATIVO');
    expect(situacaoAssociado('ATIVO', 'NÃO')).toBe('ATIVO');
    expect(situacaoAssociado('ATIVO', ' sem restrição ')).toBe('ATIVO');
    expect(associadoAtivo('ATIVO', false)).toBe(true);
  });

  it('com restrição = a restrição explica', () => {
    expect(situacaoAssociado('INATIVO', 'aguardando adesão')).toBe('AGUARDANDO ADESÃO');
    expect(situacaoAssociado('INATIVO', 'DESLIGADO')).toBe('DESLIGADO');
    expect(associadoAtivo('ATIVO', 'DESLIGADO')).toBe(false);
    expect(restricaoEfetiva(true)).toBe('COM RESTRIÇÃO');
  });

  it('cor do selo', () => {
    expect(tomSituacao('ATIVO')).toBe('success');
    expect(tomSituacao('AGUARDANDO DESLIGAMENTO')).toBe('warning');
    expect(tomSituacao('ADESÃO INDEFERIDO')).toBe('danger');
    expect(tomSituacao('TITULAR DESLIGADO')).toBe('danger');
    expect(tomSituacao(null)).toBeNull();
  });
});
