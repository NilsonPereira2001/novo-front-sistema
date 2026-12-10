import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { loadFrom } from '../../../shared/data/load-state';
import { abrirAbaPdf, entregarArquivo, mensagemDeBlob } from '../../relatorios/relatorio-arquivo';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  AcaoEtapa,
  CARTEIRINHA_API,
  ROTULO_ETAPA,
  SituacaoCarteirinha,
  paramsPdf,
  toSituacaoCarteirinha,
  tomCarteirinha,
} from './carteirinha-api';

/**
 * Situação da carteirinha na ficha do associado ou dependente: liberada ou bloqueada (pela regra
 * status + restrição; o dependente segue o titular), etapa de impressão/entrega e PDF tamanho cartão.
 */
@Component({
  selector: 'app-carteirinha-card',
  imports: [RouterLink, Alert, Icon],
  template: `
    <section class="card carteirinha" aria-labelledby="t-carteirinha">
      <header class="cab">
        <span class="cab__icone" aria-hidden="true"><app-icon name="badge-check" /></span>
        <div class="cab__texto">
          <h2 id="t-carteirinha">Carteirinha</h2>
          @if (s(); as c) {
            <p>
              <span class="status" [attr.data-tone]="tom(c)"><span class="status__dot"></span>{{ c.liberada ? 'Liberada' : 'Bloqueada' }}</span>
              @if (c.liberada) {
                · {{ rotuloEtapa[c.etapa] }}
              } @else {
                · {{ c.motivo }}
              }
            </p>
          } @else if (carregando()) {
            <p class="muted">Consultando…</p>
          }
        </div>
        @if (s(); as c) {
          <div class="cab__acoes">
            @if (c.liberada) {
              <button type="button" class="btn btn--primary btn--sm" (click)="gerar(false)" [disabled]="gerando()">
                @if (gerando() === 'so') { <span class="spinner" aria-hidden="true"></span> } @else { <app-icon name="printer" /> }
                Gerar PDF
              </button>
              @if (liberadosDependentes() > 0) {
                <button type="button" class="btn btn--secondary btn--sm" (click)="gerar(true)" [disabled]="gerando()">
                  @if (gerando() === 'todos') { <span class="spinner" aria-hidden="true"></span> } @else { <app-icon name="users" /> }
                  Com {{ liberadosDependentes() }} dependente(s)
                </button>
              }
            }
          </div>
        }
      </header>

      @if (erroCarga()) {
        <app-alert tone="danger">{{ erroCarga() }} <button type="button" class="link-button" (click)="recarregar()">Tentar de novo</button></app-alert>
      }

      @if (s(); as c) {
        <dl class="dados">
          <div><dt>Situação {{ c.tipo === 'DEPENDENTE' ? 'do dependente' : '' }}</dt><dd>{{ c.situacao }}</dd></div>
          @if (c.tipo === 'DEPENDENTE') {
            <div>
              <dt>Titular</dt>
              <dd>
                @if (c.idTitular) { <a [routerLink]="['/pessoas', c.idTitular]">{{ c.titular }}</a> } @else { — }
                @if (c.situacaoTitular) { <small>({{ c.situacaoTitular }})</small> }
              </dd>
            </div>
          }
          <div><dt>Impressa</dt><dd>{{ c.impressa ? 'Sim' : 'Não' }}</dd></div>
          <div><dt>Entregue</dt><dd>{{ c.entregue ? 'Sim' : 'Não' }}</dd></div>
        </dl>

        @if (c.pendencias.length > 0 && c.liberada) {
          <ul class="pendencias" aria-label="Pendências do cadastro">
            @for (p of c.pendencias; track p) { <li><app-icon name="alert-circle" /> {{ p }}</li> }
          </ul>
        }

        @if (c.liberada) {
          <div class="etapas" role="group" aria-label="Etapa da carteirinha">
            @if (!c.impressa) {
              <button type="button" class="btn btn--secondary btn--sm" (click)="marcar('IMPRESSA')" [disabled]="marcando()">Marcar como impressa</button>
            }
            @if (!c.entregue) {
              <button type="button" class="btn btn--secondary btn--sm" (click)="marcar('ENTREGUE')" [disabled]="marcando()">
                Marcar como entregue{{ c.impressa ? '' : ' (e impressa)' }}
              </button>
            }
            @if (c.impressa) {
              <button type="button" class="link-button" (click)="marcar('REIMPRIMIR')" [disabled]="marcando()">Nova via (voltar para "a imprimir")</button>
            }
          </div>
        }

        @if (c.dependentes.length > 0) {
          <details class="deps">
            <summary>Carteirinhas dos dependentes ({{ c.dependentes.length }})</summary>
            <ul>
              @for (d of c.dependentes; track d.idPessoa) {
                <li>
                  <a [routerLink]="['/pessoas', d.idPessoa]">{{ d.nome }}</a>
                  @if (d.parentesco) { <small>{{ d.parentesco }}</small> }
                  <span class="status" [attr.data-tone]="!d.liberada ? 'danger' : d.entregue ? 'success' : d.impressa ? 'info' : 'warning'">
                    <span class="status__dot"></span>{{ !d.liberada ? 'Bloqueada' : d.entregue ? 'Entregue' : d.impressa ? 'A entregar' : 'A imprimir' }}
                  </span>
                </li>
              }
            </ul>
          </details>
        }
      }

      @if (aviso(); as a) { <app-alert [tone]="a.tom">{{ a.texto }}</app-alert> }
    </section>
  `,
  styles: `
    .carteirinha { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4) var(--space-5); }
    .cab { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) var(--space-4); }
    .cab__icone { display: inline-flex; align-items: center; justify-content: center; width: 2.5rem; height: 2.5rem; border-radius: var(--radius-md); background: var(--color-primary-soft); color: var(--color-primary); }
    .cab__texto { flex: 1; min-width: 12rem; }
    .cab__texto h2 { margin: 0; font-size: var(--text-base, 1rem); font-weight: 700; color: var(--color-navy-900); }
    .cab__texto p { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--color-gray-600); }
    .muted { color: var(--color-text-muted); }
    .cab__acoes { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .dados { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: var(--space-2) var(--space-4); margin: 0; font-size: var(--text-sm); }
    .dados dt { font-size: var(--text-xs); color: var(--color-text-muted); }
    .dados dd { margin: 0; font-weight: 600; small { font-weight: 400; color: var(--color-text-muted); } }
    .pendencias { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); font-size: var(--text-sm); color: var(--color-warning-text, #8a5a00); }
    .pendencias li { display: inline-flex; align-items: center; gap: var(--space-1); }
    .etapas { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
    .deps { font-size: var(--text-sm); }
    .deps summary { cursor: pointer; color: var(--color-primary); font-weight: 600; }
    .deps ul { list-style: none; margin: var(--space-2) 0 0; padding: 0; }
    .deps li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); padding: var(--space-2) 0; border-bottom: 1px solid var(--color-gray-100); }
    .deps li small { color: var(--color-text-muted); }
    .deps li .status { margin-left: auto; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarteirinhaCard {
  /** Id da Pessoa (associado ou dependente). */
  readonly idPessoa = input.required<number>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly rotuloEtapa = ROTULO_ETAPA;
  protected readonly tom = tomCarteirinha;

  private readonly tentar = signal(0);
  private readonly estado = loadFrom(
    this.idPessoa,
    (id) => this.http.get<unknown>(apiUrl(CARTEIRINHA_API.situacao(id))).pipe(map(toSituacaoCarteirinha)),
    this.tentar,
  );
  /** Situação atual (atualizada direto pela resposta das ações). */
  protected readonly s = linkedSignal<SituacaoCarteirinha | null>(() => {
    const e = this.estado();
    return e.status === 'ready' ? e.data : null;
  });
  protected readonly carregando = computed(() => this.estado().status === 'loading');
  protected readonly erroCarga = computed(() => (this.estado().status === 'error' ? 'Não foi possível consultar a carteirinha.' : null));
  protected readonly liberadosDependentes = computed(() => (this.s()?.dependentes ?? []).filter((d) => d.liberada).length);

  protected readonly gerando = signal<'so' | 'todos' | null>(null);
  protected readonly marcando = signal(false);
  protected readonly aviso = signal<{ tom: 'success' | 'danger'; texto: string } | null>(null);

  protected gerar(comDependentes: boolean): void {
    if (this.gerando()) return;
    const janela = abrirAbaPdf();
    this.gerando.set(comDependentes ? 'todos' : 'so');
    this.aviso.set(null);
    this.http
      .get(apiUrl(CARTEIRINHA_API.pdf(this.idPessoa())), { params: paramsPdf(comDependentes), responseType: 'blob', observe: 'response' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.gerando.set(null);
          const id = entregarArquivo(res, 'pdf', janela, 'carteirinha');
          this.aviso.set({ tom: 'success', texto: `Carteirinha gerada (ID ${id}). Depois de imprimir, marque como impressa.` });
        },
        error: async (e: unknown) => {
          this.gerando.set(null);
          janela?.close();
          this.aviso.set({ tom: 'danger', texto: await mensagemDeBlob(e, 'gerar a carteirinha') });
        },
      });
  }

  protected marcar(etapa: AcaoEtapa): void {
    if (this.marcando()) return;
    this.marcando.set(true);
    this.aviso.set(null);
    this.http
      .post<unknown>(apiUrl(CARTEIRINHA_API.etapa(this.idPessoa())), { etapa })
      .pipe(map(toSituacaoCarteirinha), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.marcando.set(false);
          this.s.set(s);
          this.aviso.set({
            tom: 'success',
            texto: etapa === 'IMPRESSA' ? 'Marcada como impressa.' : etapa === 'ENTREGUE' ? 'Marcada como entregue.' : 'Nova via: volta para "a imprimir".',
          });
        },
        error: (e: unknown) => {
          this.marcando.set(false);
          this.aviso.set({ tom: 'danger', texto: erroUsuarios(e, 'atualizar a carteirinha') });
        },
      });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
