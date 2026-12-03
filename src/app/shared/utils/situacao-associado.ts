/**
 * Situação do associado = status + restrição.
 *
 * Regra do negócio: o associado está ATIVO quando não tem restrição; quando tem, a restrição
 * diz o motivo (AGUARDANDO ADESÃO, AGUARDANDO DESLIGAMENTO, DESLIGADO, ADESÃO INDEFERIDO…)
 * e é ela que aparece como situação. Textos como "NÃO", "SEM" ou vazio contam como sem restrição.
 * Mesma regra de `SituacaoAssociado` no back.
 */

const SEM_RESTRICAO = new Set(['NAO', 'N', 'SEM', 'SEM_RESTRICAO', 'NENHUMA', 'FALSE', '0']);

function chave(v: string): string {
  return v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

/** Restrição efetiva (maiúsculas) ou null quando não há. `true` (API antiga) = "COM RESTRIÇÃO". */
export function restricaoEfetiva(restricao: string | boolean | null | undefined): string | null {
  if (restricao === true) return 'COM RESTRIÇÃO';
  if (typeof restricao !== 'string') return null;
  const r = restricao.trim();
  return r === '' || SEM_RESTRICAO.has(chave(r)) ? null : r.toLocaleUpperCase('pt-BR');
}

/** Situação para exibir: a restrição, ou ATIVO quando não há restrição. */
export function situacaoAssociado(
  _status: string | null | undefined,
  restricao: string | boolean | null | undefined,
): string {
  return restricaoEfetiva(restricao) ?? 'ATIVO';
}

export function associadoAtivo(_status: string | null | undefined, restricao: string | boolean | null | undefined): boolean {
  return restricaoEfetiva(restricao) === null;
}

/** Cor do selo: ativo = verde; aguardando = amarelo; desligado/indeferido/inativo = vermelho. */
export function tomSituacao(situacao: string | null | undefined): 'success' | 'warning' | 'danger' | null {
  if (!situacao) return null;
  const k = chave(situacao);
  if (k === 'ATIVO' || k === 'ATIVA') return 'success';
  if (/DESLIGAD|INATIV|INDEFERID|CANCELAD|EXCLUID|FALECID/.test(k)) return 'danger';
  return 'warning';
}
