import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../../../core/config/terminologia';
import { apiUrl } from '../../../../core/http/api-url';
import { Icon } from '../../../../shared/components/icon/icon';
import { LoadError } from '../../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../../shared/data/load-state';
import { dia } from '../../../conveniadas/data/conveniadas-api';
import { PLANOS_API, toVidas } from '../../../planos-saude/data/planos-saude-api';

/**
 * Aba "Plano de saúde" da ficha: planos da pessoa e, se for titular, dos dependentes dele.
 * Inclusão e exclusão ficam na tela do plano (Financeiro › Planos de saúde › Vidas).
 */
@Component({
  selector: 'app-aba-planos',
  imports: [CurrencyPipe, DatePipe, RouterLink, Icon, LoadError],
  template: `
    @let e = estado();
    @if (e.status === 'error') {
      <app-load-error [kind]="e.kind" (retry)="tentar.update((n) => n + 1)" />
    } @else if (e.status === 'loading') {
      <div class="lista-carregando" aria-busy="true">Carregando planos…</div>
    } @else {
      <div class="lista-barra lista-barra--entre">
        <p class="lista-resumo">
          @if (ativos().length) {
            <strong>{{ ativos().length }}</strong> {{ ativos().length === 1 ? 'plano ativo' : 'planos ativos' }}
            @if (descontado() > 0) { · descontado por mês <strong>{{ descontado() | currency: 'BRL' }}</strong> }
          } @else { Sem plano de saúde ativo. }
        </p>
        <a class="btn btn--secondary btn--sm" routerLink="/planos-saude"><app-icon name="shield" /> Planos de saúde</a>
      </div>
      @if (e.data.length === 0) {
        <div class="state">
          <span class="state__icon"><app-icon name="shield" /></span>
          <p class="state__title">Nenhum plano de saúde</p>
          <p class="state__text">Para incluir, abra o plano em Planos de saúde › Vidas › Incluir vida.</p>
        </div>
      } @else {
        <div class="table-scroll">
          <table class="data-table">
            <caption class="sr-only">Planos de saúde</caption>
            <thead>
              <tr>
                <th scope="col">Beneficiário</th>
                <th scope="col">Plano / produto</th>
                <th scope="col">Cobrança</th>
                <th scope="col">Valor atual</th>
                <th scope="col">Situação</th>
              </tr>
            </thead>
            <tbody>
              @for (v of e.data; track v.id) {
                <tr>
                  <td>
                    <strong>{{ v.nome }}</strong>
                    <span class="muted bloco">{{ v.vinculo === 'TITULAR' ? 'Titular' : 'Dependente' + (v.parentesco ? ' · ' + v.parentesco : '') }}@if (v.numeroCarteira) { · carteira {{ v.numeroCarteira }} }</span>
                  </td>
                  <td><a [routerLink]="['/planos-saude', v.idPlano]">{{ v.plano }}</a><span class="muted bloco">{{ v.produto }}</span></td>
                  <td>{{ v.cobranca === 'DESCONTO' ? 'Descontado pela associação' : 'Paga direto ao plano' }}</td>
                  <td>{{ v.valorAtual !== null ? (v.valorAtual | currency: 'BRL') : '—' }}</td>
                  <td>
                    <span class="status" [attr.data-tone]="v.ativo ? 'success' : 'neutral'"><span class="status__dot"></span>{{ v.ativo ? 'Ativo' : 'Excluído' }}</span>
                    <span class="muted bloco">@if (v.ativo) { desde {{ data(v.desde) | date: 'dd/MM/yyyy' }} } @else { em {{ data(v.ate) | date: 'dd/MM/yyyy' }} }</span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--space-4); }
    .bloco { display: block; font-size: var(--text-xs); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AbaPlanos {
  readonly pessoaId = input.required<number>();

  private readonly http = inject(HttpClient);
  protected readonly termos = TERMOS;
  protected readonly data = dia;
  protected readonly tentar = signal(0);
  protected readonly estado = loadFrom(this.pessoaId, (id) => this.http.get<unknown>(apiUrl(PLANOS_API.porPessoa(id))).pipe(map(toVidas)), this.tentar);
  protected readonly ativos = computed(() => {
    const e = this.estado();
    return e.status === 'ready' ? e.data.filter((v) => v.ativo) : [];
  });
  protected readonly descontado = computed(() =>
    Math.round(this.ativos().filter((v) => v.cobranca === 'DESCONTO').reduce((s, v) => s + (v.valorAtual ?? 0), 0) * 100) / 100,
  );
}
