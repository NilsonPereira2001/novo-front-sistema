import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { BRANDING } from '../../core/config/branding';
import { SituacaoSistemaStore } from '../../core/sistema/situacao-sistema';
import { Icon } from '../../shared/components/icon/icon';
import { TenantLogo } from '../../shared/components/tenant-logo/tenant-logo';

/** Tela única quando a plataforma bloqueou o acesso desta empresa. */
@Component({
  selector: 'app-indisponivel',
  imports: [Icon, TenantLogo],
  template: `
    <main class="pagina">
      <section class="cartao" aria-labelledby="t-indisp">
        <app-tenant-logo />
        <span class="icone" aria-hidden="true"><app-icon name="lock" /></span>
        <h1 id="t-indisp">Acesso indisponível</h1>
        <p class="mensagem">{{ store.mensagem() ?? 'O sistema está disponível novamente.' }}</p>
        <p class="empresa">{{ branding.tenant.name }} · {{ branding.systemName }}</p>
        <button type="button" class="btn btn--primary" (click)="tentar()" [disabled]="consultando()">
          @if (consultando()) { <span class="spinner" aria-hidden="true"></span> Verificando… } @else { <app-icon name="refresh-cw" /> Tentar de novo }
        </button>
        @if (aindaBloqueado()) { <p class="ainda" role="status">Continua indisponível.</p> }
        <p class="suporte">Suporte: {{ branding.platform.name }}</p>
      </section>
    </main>
  `,
  styles: `
    .pagina { min-height: 100dvh; display: grid; place-items: center; padding: var(--space-6) var(--space-4); background: var(--color-gray-50); }
    .cartao { display: flex; flex-direction: column; align-items: center; gap: var(--space-3); width: 100%; max-width: 30rem; padding: var(--space-8) var(--space-6);
      border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: var(--shadow-md); text-align: center; }
    .icone { display: inline-flex; align-items: center; justify-content: center; width: 3rem; height: 3rem; border-radius: 999px; background: var(--color-danger-soft); color: var(--color-danger); }
    h1 { margin: 0; font-size: 1.4rem; color: var(--color-navy-900); }
    .mensagem { margin: 0; font-size: var(--text-base, 1rem); color: var(--color-gray-700); line-height: 1.5; }
    .empresa, .suporte, .ainda { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Indisponivel {
  protected readonly store = inject(SituacaoSistemaStore);
  protected readonly branding = inject(BRANDING);
  private readonly router = inject(Router);
  protected readonly consultando = signal(false);
  protected readonly aindaBloqueado = signal(false);

  protected async tentar(): Promise<void> {
    this.consultando.set(true);
    this.aindaBloqueado.set(false);
    const s = await this.store.reconsultar();
    this.consultando.set(false);
    if (s.situacao === 'BLOQUEADA') this.aindaBloqueado.set(true);
    else void this.router.navigateByUrl('/');
  }
}
