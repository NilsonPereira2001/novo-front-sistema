/**
 * Carteirinha de associado/dependente (CarteirinhaController, PR #8 do back-novo).
 *   GET  pessoas/{id}/carteirinha                             situação
 *   GET  pessoas/{id}/carteirinha/pdf?dependentes=true|false  PDF cartão (CARTEIRINHA_EMITIR)
 *   POST pessoas/{id}/carteirinha/etapa {etapa}               IMPRESSA | ENTREGUE | REIMPRIMIR
 *
 * Regra: associado sem restrição = liberada; dependente ativo com titular sem restrição = liberada.
 * Com restrição, a carteirinha fica bloqueada e a restrição explica o motivo.
 */

import { HttpParams } from '@angular/common/http';

import { UnexpectedResponseError } from '../../../core/http/load-error';
import { JsonRecord, isRecord, readNumber, readString } from '../../../shared/utils/json-read';

export const CARTEIRINHA_API = {
  situacao: (id: number) => `/pessoas/${id}/carteirinha`,
  pdf: (id: number) => `/pessoas/${id}/carteirinha/pdf`,
  etapa: (id: number) => `/pessoas/${id}/carteirinha/etapa`,
} as const;

export type EtapaCarteirinha = 'A_IMPRIMIR' | 'A_ENTREGAR' | 'ENTREGUE';
export type AcaoEtapa = 'IMPRESSA' | 'ENTREGUE' | 'REIMPRIMIR';

export interface DependenteCarteirinha {
  readonly idPessoa: number;
  readonly nome: string;
  readonly parentesco: string | null;
  readonly liberada: boolean;
  readonly impressa: boolean;
  readonly entregue: boolean;
}

export interface SituacaoCarteirinha {
  readonly idPessoa: number;
  readonly nome: string;
  readonly tipo: string;
  readonly matricula: string | null;
  readonly situacao: string;
  readonly liberada: boolean;
  readonly motivo: string | null;
  readonly impressa: boolean;
  readonly entregue: boolean;
  readonly etapa: EtapaCarteirinha;
  readonly temFoto: boolean;
  readonly temQrCode: boolean;
  readonly idTitular: number | null;
  readonly titular: string | null;
  readonly parentesco: string | null;
  readonly situacaoTitular: string | null;
  readonly dependentes: readonly DependenteCarteirinha[];
  readonly pendencias: readonly string[];
}

const txt = (r: JsonRecord, k: string): string | null => readString(r, [k]);
const bool = (r: JsonRecord, k: string): boolean => r[k] === true;
const ETAPAS: readonly EtapaCarteirinha[] = ['A_IMPRIMIR', 'A_ENTREGAR', 'ENTREGUE'];

export function toSituacaoCarteirinha(body: unknown): SituacaoCarteirinha {
  if (!isRecord(body)) throw new UnexpectedResponseError();
  const id = readNumber(body, ['idPessoa']);
  if (id === null) throw new UnexpectedResponseError();
  const etapa = txt(body, 'etapa');
  return {
    idPessoa: id,
    nome: txt(body, 'nome') ?? '',
    tipo: txt(body, 'tipo') ?? '',
    matricula: txt(body, 'matricula'),
    situacao: txt(body, 'situacao') ?? '—',
    liberada: bool(body, 'liberada'),
    motivo: txt(body, 'motivo'),
    impressa: bool(body, 'impressa'),
    entregue: bool(body, 'entregue'),
    etapa: ETAPAS.includes(etapa as EtapaCarteirinha) ? (etapa as EtapaCarteirinha) : 'A_IMPRIMIR',
    temFoto: bool(body, 'temFoto'),
    temQrCode: bool(body, 'temQrCode'),
    idTitular: readNumber(body, ['idTitular']),
    titular: txt(body, 'titular'),
    parentesco: txt(body, 'parentesco'),
    situacaoTitular: txt(body, 'situacaoTitular'),
    dependentes: (Array.isArray(body['dependentes']) ? body['dependentes'] : []).filter(isRecord).flatMap((d) => {
      const idp = readNumber(d, ['idPessoa']);
      return idp === null
        ? []
        : [{ idPessoa: idp, nome: txt(d, 'nome') ?? '', parentesco: txt(d, 'parentesco'), liberada: bool(d, 'liberada'), impressa: bool(d, 'impressa'), entregue: bool(d, 'entregue') }];
    }),
    pendencias: Array.isArray(body['pendencias']) ? body['pendencias'].filter((p): p is string => typeof p === 'string') : [],
  };
}

export const ROTULO_ETAPA: Readonly<Record<EtapaCarteirinha, string>> = {
  A_IMPRIMIR: 'A imprimir',
  A_ENTREGAR: 'Impressa, a entregar',
  ENTREGUE: 'Entregue',
};

/** Tom do selo: bloqueada = perigo; liberada conforme a etapa. */
export function tomCarteirinha(s: Pick<SituacaoCarteirinha, 'liberada' | 'etapa'>): 'danger' | 'success' | 'warning' | 'info' {
  if (!s.liberada) return 'danger';
  return s.etapa === 'ENTREGUE' ? 'success' : s.etapa === 'A_ENTREGAR' ? 'info' : 'warning';
}

export function paramsPdf(comDependentes: boolean): HttpParams {
  return new HttpParams().set('dependentes', comDependentes);
}
