import { paramsPdf, toSituacaoCarteirinha, tomCarteirinha } from './carteirinha-api';

describe('carteirinha', () => {
  it('lê a situação de dependente bloqueado pelo titular', () => {
    const s = toSituacaoCarteirinha({
      idPessoa: 5, nome: 'ANA', tipo: 'DEPENDENTE', situacao: 'INADIMPLENTE', liberada: false, motivo: 'Titular com restrição: INADIMPLENTE.',
      impressa: true, entregue: false, etapa: 'A_ENTREGAR', idTitular: 2, titular: 'JOÃO', situacaoTitular: 'INADIMPLENTE',
      dependentes: [], pendencias: ['Sem foto no cadastro'],
    });
    expect(s.liberada).toBe(false);
    expect(s.idTitular).toBe(2);
    expect(s.pendencias.length).toBe(1);
    expect(tomCarteirinha(s)).toBe('danger');
  });

  it('etapa e tom quando liberada', () => {
    const s = toSituacaoCarteirinha({ idPessoa: 1, liberada: true, etapa: 'XYZ', dependentes: [{ idPessoa: 9, nome: 'X', liberada: true }, { nome: 'sem id' }] });
    expect(s.etapa).toBe('A_IMPRIMIR');
    expect(s.dependentes.length).toBe(1);
    expect(tomCarteirinha(s)).toBe('warning');
    expect(tomCarteirinha({ liberada: true, etapa: 'ENTREGUE' })).toBe('success');
  });

  it('rejeita resposta sem id e monta o parâmetro do PDF', () => {
    let erro = false;
    try {
      toSituacaoCarteirinha({ nome: 'x' });
    } catch {
      erro = true;
    }
    expect(erro).toBe(true);
    expect(paramsPdf(true).get('dependentes')).toBe('true');
  });
});
