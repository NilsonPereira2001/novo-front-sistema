import {
  CONFIGURACOES_API,
  ItemTabela,
  TabelaApoio,
  corpoItem,
  dataHoraLocal,
  filtrarItens,
  formatarDataHora,
  paramsLog,
  toAparencia,
  toDetalheErro,
  toItens,
  toPaginaLog,
  toTabelas,
  toIsencoes,
  totalIsencoes,
  corpoIsencao,
} from './configuracoes-api';
import { diasAtras } from '../components/logs-sistema';

const UNIDADE: TabelaApoio = {
  chave: 'unidade',
  titulo: 'Unidades',
  grupo: 'CADASTRO',
  temSigla: false,
  chavePai: 'instituicao',
  tituloPai: 'Instituições',
  renomeavel: true,
  aviso: null,
};

describe('configurações: API', () => {
  it('monta os caminhos', () => {
    expect(CONFIGURACOES_API.tabela('tipo-socio')).toBe('/configuracoes/tabelas/tipo-socio');
    expect(CONFIGURACOES_API.item('unidade', 4)).toBe('/configuracoes/tabelas/unidade/4');
    expect(CONFIGURACOES_API.logs('erros')).toBe('/configuracoes/logs/erros');
  });

  it('lê o catálogo e põe grupo desconhecido em "OUTROS"', () => {
    const t = toTabelas([
      { chave: 'graduacao', titulo: 'Graduações', grupo: 'CADASTRO', temSigla: true, renomeavel: true },
      { chave: 'x', titulo: 'X', grupo: 'NOVO', renomeavel: false, aviso: 'Não renomeia' },
      { titulo: 'sem chave' },
    ]);
    expect(t.length).toBe(2);
    expect(t[0].temSigla).toBe(true);
    expect(t[1].grupo).toBe('OUTROS');
    expect(t[1].renomeavel).toBe(false);
    expect(() => toTabelas({})).toThrow();
  });

  it('lê itens', () => {
    const i = toItens([{ id: 1, nome: '1º BPM', idPai: 5, nomePai: 'PM', protegido: false }]);
    expect(i[0]).toEqual({ id: 1, nome: '1º BPM', sigla: null, idPai: 5, nomePai: 'PM', protegido: false });
    expect(() => toItens([{ nome: 'sem id' }])).toThrow();
  });

  it('corpo do item: maiúsculas, sem id, só os campos da tabela', () => {
    const c = corpoItem(UNIDADE, { nome: '  1º   bpm ', sigla: 'x', idPai: 5 });
    expect(c).toEqual({ nome: '1º BPM', idPai: 5 });
    expect('id' in c).toBe(false);
    const g = corpoItem({ ...UNIDADE, temSigla: true, chavePai: null }, { nome: 'cabo', sigla: ' ', idPai: null });
    expect(g).toEqual({ nome: 'CABO', sigla: null });
  });

  it('filtra sem acento e em sigla ou pai', () => {
    const itens: ItemTabela[] = [
      { id: 1, nome: 'POLÍCIA MILITAR', sigla: 'PM', idPai: null, nomePai: null, protegido: false },
      { id: 2, nome: 'BOMBEIROS', sigla: 'CBM', idPai: null, nomePai: 'SEGURANÇA', protegido: false },
    ];
    expect(filtrarItens(itens, 'policia').map((i) => i.id)).toEqual([1]);
    expect(filtrarItens(itens, 'cbm').map((i) => i.id)).toEqual([2]);
    expect(filtrarItens(itens, 'seguranca').map((i) => i.id)).toEqual([2]);
    expect(filtrarItens(itens, '  ').length).toBe(2);
  });

  it('lê a aparência e descarta cor inválida', () => {
    expect(toAparencia({ corPrincipal: '#157347', corEscura: 'xx', alteradoPor: 'ANA' })).toEqual({
      corPrincipal: '#157347',
      corEscura: null,
      alteradoPor: 'ANA',
      alteradoEm: null,
    });
  });

  it('monta os parâmetros do log sem campos vazios', () => {
    const p = paramsLog({ de: '2026-12-01', ate: '', texto: '  admin ' }, 2, 50);
    expect(p.get('pagina')).toBe('2');
    expect(p.get('tamanho')).toBe('50');
    expect(p.get('de')).toBe('2026-12-01');
    expect(p.has('ate')).toBe(false);
    expect(p.get('texto')).toBe('admin');
  });

  it('lê a página de acessos com a saída formatada', () => {
    const p = toPaginaLog('acessos', {
      itens: [{ id: 9, entrada: '2026-12-31T08:00:00', saida: '2026-12-31T17:30:10', usuario: 'ANA', ip: '10.0.0.1', navegador: 'Chrome · Windows', acao: 'LOGIN' }],
      total: 1,
    });
    expect(p.total).toBe(1);
    expect(p.itens[0].dataHora).toBe('2026-12-31T08:00:00');
    expect(p.itens[0].colunas).toEqual(['LOGIN', '31/12/2026 17:30', '10.0.0.1', 'Chrome · Windows']);
  });

  it('lê erros e deferimentos', () => {
    const e = toPaginaLog('erros', { itens: [{ id: 1, dataHora: '2026-12-31T10:00:00', origem: '/pessoas', mensagem: 'Falha' }], total: 1 });
    expect(e.itens[0].colunas).toEqual(['/pessoas', 'Falha']);
    const d = toPaginaLog('deferimentos', { itens: [{ id: 2, associado: 'JOÃO', tipo: 'INCLUSAO', status: 'DEFERIDO' }], total: 1 });
    expect(d.itens[0].colunas).toEqual(['JOÃO', 'INCLUSAO', 'DEFERIDO', null]);
    expect(() => toPaginaLog('erros', { total: 0 })).toThrow();
  });

  it('lê o detalhe do erro mantendo a pilha como veio', () => {
    const d = toDetalheErro({ id: 3, mensagem: 'x', detalhe: '  at A\n  at B' });
    expect(d.detalhe).toBe('  at A\n  at B');
  });

  it('datas locais', () => {
    const d = dataHoraLocal('2026-12-31T23:59:58.123')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([2026, 11, 31, 23, 59, 58]);
    expect(dataHoraLocal(null)).toBeNull();
    expect(formatarDataHora('2027-01-01T00:05:00')).toBe('01/01/2027 00:05');
    expect(diasAtras(30, new Date(2027, 0, 1))).toBe('2026-12-02');
  });

  it('isenções por tipo de sócio', () => {
    const d = toIsencoes({
      tipos: [{ id: 1, nome: 'BENEMÉRITO', associadosAtivos: 3, convenios: [10], planosSaude: true, valorIsento: 120 }, { nome: 'sem id' }],
      convenios: [{ id: 10, nome: 'MENSALIDADE', propria: true, valor: 40 }, { id: 11, nome: 'ODONTO', propria: false, valor: 30 }],
      associadosSemTipo: 2,
    });
    expect(d.tipos.length).toBe(1);
    expect(totalIsencoes(d.tipos[0])).toBe(2);
    expect(d.convenios[0].propria).toBe(true);
    expect(d.convenios[1].propria).toBe(false);
    expect(corpoIsencao([11, 10, 11], false)).toEqual({ convenios: [10, 11], planosSaude: false });
    expect(() => toIsencoes({ tipos: [] })).toThrow();
  });
});
