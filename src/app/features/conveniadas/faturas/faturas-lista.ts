import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { ListaFaturas } from '../components/lista-faturas';
import { CONVENIADAS_API, Geracao, toGeracao, toPendencia } from '../data/conveniadas-api';

/**
 * Faturas das empresas conveniadas. As faturas saem sozinhas ao iniciar o lançamento do mês e antes de
 * fechá-lo; aqui dá para gerar de novo (entra o que foi lançado depois, sem duplicar).
 */
@Component({
  selector: 'app-faturas-lista',
  imports: [CurrencyPipe, RouterLink, Alert, Icon, ListaFaturas],
  template: `
    <header class="page-header">
      <div class="page-header__text">
        <p class="page-eyebrow">Financeiro</p>
        <h1 class="page-title">Faturas de empresas conveniadas</h1>
        <p class="page-subtitle">Cada empresa paga o total dos funcionários associados e desconta de cada um por conta própria.</p>
      </div>
      <div class="page-header__actions">
        <a class="btn btn--secondary" routerLink="/conveniadas/empresas"><app-icon name="building" /> Empresas</a>
      </div>
    </header>

    @if (pend(); as p) {
      @if (p.debitos > 0) {
        <section class="card bloco pendencia" aria-live="polite">
          <p class="nota">
            <strong>{{ p.debitos }} {{ p.debitos === 1 ? 'débito' : 'débitos' }} ({{ p.valor | currency: 'BRL' }})</strong>
            de funcionários do lançamento NSA {{ p.nsa }} ainda fora de fatura.
          </p>
          <button type="button" class="btn btn--primary btn--sm" (click)="gerar()" [disabled]="gerando()">
            @if (gerando()) { <span class="spinner" aria-hidden="true"></span> Gerando… } @else { Gerar faturas }
          </button>
        </section>
      }
    }
    @if (resultado(); as r) {
      <app-alert tone="success">
        @if (r.debitosFaturados === 0) { Nada novo para faturar. }
        @else {
          {{ r.debitosFaturados }} {{ r.debitosFaturados === 1 ? 'débito faturado' : 'débitos faturados' }} ({{ r.valorFaturado | currency: 'BRL' }}):
          {{ r.faturasCriadas }} {{ r.faturasCriadas === 1 ? 'fatura nova' : 'faturas novas' }}, {{ r.faturasAtualizadas }} {{ r.faturasAtualizadas === 1 ? 'atualizada' : 'atualizadas' }}.
        }
        @if (r.debitosEmpresaInativa > 0) { {{ r.debitosEmpresaInativa }} de empresas com convênio encerrado ficaram com o próprio {{ termos.membroMin }}. }
      </app-alert>
    }
    @if (erro(); as m) { <app-alert tone="danger">{{ m }}</app-alert> }

    <app-lista-faturas [versao]="versao()" />
  `,
  styleUrl: '../conveniadas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FaturasListaPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly termos = TERMOS;
  protected readonly versao = signal(0);
  protected readonly pendencia = loadFrom(this.versao, () => this.http.get<unknown>(apiUrl(CONVENIADAS_API.pendencia)).pipe(map(toPendencia)));
  protected readonly pend = computed(() => {
    const e = this.pendencia();
    return e.status === 'ready' ? e.data : null;
  });
  protected readonly gerando = signal(false);
  protected readonly resultado = signal<Geracao | null>(null);
  protected readonly erro = signal<string | null>(null);

  protected gerar(): void {
    if (this.gerando()) return;
    this.gerando.set(true);
    this.erro.set(null);
    this.resultado.set(null);
    this.http
      .post<unknown>(apiUrl(CONVENIADAS_API.gerar), null)
      .pipe(map(toGeracao), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.gerando.set(false);
          this.resultado.set(r);
          this.versao.update((n) => n + 1);
        },
        error: (e: unknown) => {
          this.gerando.set(false);
          this.erro.set(erroUsuarios(e, 'gerar as faturas'));
        },
      });
  }
}
