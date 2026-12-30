import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { SituacaoInicial, lerSituacao, situacaoInicial } from '../config/configuracao-inicial';
import { apiUrl, isApiRequest } from '../http/api-url';

/** Status HTTP que o back usa quando a plataforma deixou o sistema somente leitura ou bloqueado. */
export const STATUS_BLOQUEIO = 423;
export const ROTA_INDISPONIVEL = '/indisponivel';

const PADRAO_LEITURA = 'O sistema está somente para consulta no momento. Alterações estão desativadas.';
const PADRAO_BLOQUEIO = 'O acesso ao sistema está suspenso. Fale com o suporte.';

/**
 * Situação da empresa definida pela plataforma de administração.
 * Começa com o que foi lido ao abrir e é atualizada por toda resposta 423 do back.
 */
@Injectable({ providedIn: 'root' })
export class SituacaoSistemaStore {
  private readonly estado = signal<SituacaoInicial>(situacaoInicial);

  readonly situacao = computed(() => this.estado().situacao);
  readonly somenteLeitura = computed(() => this.estado().situacao === 'SOMENTE_LEITURA');
  readonly bloqueado = computed(() => this.estado().situacao === 'BLOQUEADA');
  readonly mensagem = computed(() => {
    const e = this.estado();
    if (e.mensagem) return e.mensagem;
    return e.situacao === 'BLOQUEADA' ? PADRAO_BLOQUEIO : e.situacao === 'SOMENTE_LEITURA' ? PADRAO_LEITURA : null;
  });

  atualizar(s: SituacaoInicial): void {
    this.estado.set(s);
  }

  /** Consulta de novo (botão "Tentar de novo" da tela de indisponível). */
  async reconsultar(): Promise<SituacaoInicial> {
    try {
      const r = await fetch(apiUrl('/sistema/situacao'), { cache: 'no-store', headers: { Accept: 'application/json' } });
      const s = r.ok ? lerSituacao(await r.json()) : null;
      if (s) this.estado.set(s);
    } catch {
      // mantém a última conhecida
    }
    return this.estado();
  }
}

/** Resposta 423: atualiza a situação; se bloqueado, leva para a tela de indisponível. */
export const situacaoInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiRequest(request.url)) return next(request);
  const store = inject(SituacaoSistemaStore);
  const router = inject(Router);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === STATUS_BLOQUEIO) {
        const s = lerSituacao(corpo(error.error));
        if (s) {
          store.atualizar(s);
          if (s.situacao === 'BLOQUEADA' && router.url !== ROTA_INDISPONIVEL) void router.navigateByUrl(ROTA_INDISPONIVEL);
        }
      }
      return throwError(() => error);
    }),
  );
};

/** Bloqueado → nenhuma tela abre (nem o login), só a de indisponível. */
export const sistemaLiberadoGuard: CanActivateFn = () => {
  const store = inject(SituacaoSistemaStore);
  return store.bloqueado() ? inject(Router).parseUrl(ROTA_INDISPONIVEL) : true;
};

/** Corpo do erro pode chegar como objeto, texto JSON ou Blob (downloads); Blob fica sem leitura. */
function corpo(b: unknown): unknown {
  if (typeof b === 'string' && b.trim().startsWith('{')) {
    try {
      return JSON.parse(b);
    } catch {
      return null;
    }
  }
  return b;
}
