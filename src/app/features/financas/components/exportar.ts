import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { abrirAbaPdf, entregarArquivo, mensagemDeBlob } from '../../relatorios/relatorio-arquivo';

type Formato = 'pdf' | 'xls' | 'csv';

/** Botões PDF / Excel / CSV. Cada arquivo sai com ID único (registrado no log de relatórios). */
@Component({
  selector: 'app-financas-exportar',
  imports: [Alert, Icon],
  template: `
    <div class="exportar" role="group" aria-label="Exportar">
      @for (f of formatos; track f.key) {
        <button type="button" class="btn btn--secondary btn--sm" (click)="gerar(f.key)" [disabled]="gerando() !== null || desabilitado()">
          @if (gerando() === f.key) { <span class="spinner" aria-hidden="true"></span> } @else { <app-icon [name]="f.icone" /> }
          {{ f.nome }}
        </button>
      }
    </div>
    @if (ultimo(); as u) { <p class="id" role="status">Relatório {{ u }} gerado e registrado.</p> }
    @if (erro()) { <app-alert tone="danger">{{ erro() }}</app-alert> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-2); }
    .exportar { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .id { margin: 0; font-size: var(--text-xs); color: var(--color-text-muted); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinancasExportar {
  readonly caminho = input.required<string>();
  readonly params = input.required<HttpParams>();
  readonly nome = input.required<string>();
  readonly desabilitado = input(false);

  private readonly http = inject(HttpClient);
  protected readonly formatos: readonly { key: Formato; nome: string; icone: 'printer' | 'download' | 'file-text' }[] = [
    { key: 'pdf', nome: 'PDF', icone: 'printer' },
    { key: 'xls', nome: 'Excel', icone: 'download' },
    { key: 'csv', nome: 'CSV', icone: 'file-text' },
  ];
  protected readonly gerando = signal<Formato | null>(null);
  protected readonly ultimo = signal<string | null>(null);
  protected readonly erro = signal<string | null>(null);

  protected gerar(formato: Formato): void {
    if (this.gerando()) return;
    const janela = formato === 'pdf' ? abrirAbaPdf() : null;
    this.gerando.set(formato);
    this.erro.set(null);
    this.ultimo.set(null);
    this.http
      .get(apiUrl(this.caminho()), { params: this.params().set('formato', formato), responseType: 'blob', observe: 'response' })
      .subscribe({
        next: (res) => {
          this.gerando.set(null);
          this.ultimo.set(entregarArquivo(res, formato, janela, this.nome()));
        },
        error: async (e: unknown) => {
          this.gerando.set(null);
          janela?.close();
          this.erro.set(await mensagemDeBlob(e, formato === 'pdf' ? 'gerar o PDF' : 'exportar'));
        },
      });
  }
}
