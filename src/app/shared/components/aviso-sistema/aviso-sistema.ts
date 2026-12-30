import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { SituacaoSistemaStore } from '../../../core/sistema/situacao-sistema';
import { Icon } from '../icon/icon';

/** Faixa no topo quando a plataforma deixou o sistema somente para consulta. */
@Component({
  selector: 'app-aviso-sistema',
  imports: [Icon],
  template: `
    @if (store.somenteLeitura()) {
      <div class="aviso" role="status">
        <app-icon name="lock" />
        <span><strong>Somente consulta.</strong> {{ store.mensagem() }}</span>
      </div>
    }
  `,
  styles: `
    .aviso { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-4); background: var(--color-warning-soft, #fff4d6);
      color: var(--color-warning-text, #7a4b00); border-bottom: 1px solid var(--color-warning, #e0a400); font-size: var(--text-sm); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvisoSistema {
  protected readonly store = inject(SituacaoSistemaStore);
}
