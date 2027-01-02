import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { AparenciaSistema } from './components/aparencia-sistema';
import { IsencoesTipo } from './components/isencoes-tipo';
import { LogsSistema } from './components/logs-sistema';
import { PixConfig } from './components/pix-config';
import { TabelasApoio } from './components/tabelas-apoio';

type Aba = 'tabelas' | 'isencoes' | 'pix' | 'aparencia' | 'logs';

/**
 * Administração › Configurações: tabelas de apoio dos cadastros, cores do sistema e logs.
 * Rota: /administracao/configuracoes?aba=tabelas|isencoes|pix|aparencia|logs
 * Permissões (back): CONFIGURACOES_TABELAS, CONFIGURACOES_ISENCOES, CONFIGURACOES_PIX, CONFIGURACOES_APARENCIA, LOGS_VER.
 */
@Component({
  selector: 'app-configuracoes',
  imports: [AparenciaSistema, IsencoesTipo, LogsSistema, PixConfig, TabelasApoio],
  template: `
    <header class="page-header">
      <div class="page-header__text">
        <p class="page-eyebrow">Administração</p>
        <h1 class="page-title">Configurações</h1>
        <p class="page-subtitle">Listas usadas nos cadastros, o que não é descontado de cada tipo de sócio, cores do sistema e registros de uso.</p>
      </div>
    </header>

    <div class="segmented" role="tablist" aria-label="Configurações">
      @for (a of abas; track a.key) {
        <button type="button" role="tab" class="segmented__item" [class.is-active]="aba() === a.key" [attr.aria-selected]="aba() === a.key" (click)="trocarAba(a.key)">
          {{ a.nome }}
        </button>
      }
    </div>

    @switch (aba()) {
      @case ('tabelas') { <app-tabelas-apoio /> }
      @case ('isencoes') { <app-isencoes-tipo /> }
      @case ('pix') { <app-pix-config /> }
      @case ('aparencia') { <app-aparencia-sistema /> }
      @case ('logs') { <app-logs-sistema /> }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--space-5); }
    .segmented { align-self: flex-start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfiguracoesPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly abas: readonly { key: Aba; nome: string }[] = [
    { key: 'tabelas', nome: 'Tabelas de apoio' },
    { key: 'isencoes', nome: 'Descontos por tipo de sócio' },
    { key: 'pix', nome: 'Pix Automático' },
    { key: 'aparencia', nome: 'Aparência' },
    { key: 'logs', nome: 'Logs do sistema' },
  ];

  protected readonly aba = computed<Aba>(() => {
    const a = this.params().get('aba');
    return a === 'aparencia' || a === 'logs' || a === 'isencoes' || a === 'pix' ? a : 'tabelas';
  });

  protected trocarAba(a: Aba): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { aba: a === 'tabelas' ? null : a }, queryParamsHandling: 'merge' });
  }
}
