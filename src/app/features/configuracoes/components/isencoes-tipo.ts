import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { CONFIGURACOES_API, Isencoes, TipoIsencao, corpoIsencao, toIsencoes, totalIsencoes } from '../data/configuracoes-api';

/**
 * O que NÃO é descontado no lançamento mensal de cada tipo de sócio.
 * Ex.: benemérito não paga a mensalidade, mas paga os convênios externos.
 */
@Component({
  selector: 'app-isencoes-tipo',
  imports: [CurrencyPipe, Alert, Icon, LoadError],
  template: `
    @let e = estado();
    @if (e.status === 'error') {
      <section class="card"><app-load-error [kind]="e.kind" (retry)="recarregar()" /></section>
    } @else if (e.status === 'loading') {
      <section class="card"><div class="lista-carregando" aria-busy="true">Carregando…</div></section>
    } @else {
      @let d = dados() ?? e.data;
      @if (d.tipos.length === 0) {
        <section class="card">
          <div class="state">
            <span class="state__icon"><app-icon name="users" /></span>
            <p class="state__title">Nenhum tipo de sócio cadastrado</p>
            <p class="state__text">Cadastre os tipos em Tabelas de apoio › Tipos de sócio.</p>
          </div>
        </section>
      } @else {
        <div class="isencoes">
          <nav class="card menu" aria-label="Tipos de sócio">
            <p class="menu__grupo">Tipos de sócio</p>
            <ul>
              @for (t of d.tipos; track t.id) {
                <li>
                  <button type="button" class="menu__item" [class.is-active]="idTipo() === t.id" [attr.aria-current]="idTipo() === t.id ? 'true' : null" (click)="escolher(t.id)">
                    <span>{{ t.nome }}</span>
                    <span class="menu__extra">{{ t.associadosAtivos }} {{ t.associadosAtivos === 1 ? termos.membroMin : termos.membrosMin }}@if (total(t)) { · {{ total(t) }} {{ total(t) === 1 ? 'isenção' : 'isenções' }} }</span>
                  </button>
                </li>
              }
            </ul>
            @if (d.associadosSemTipo > 0) { <p class="menu__nota">{{ d.associadosSemTipo }} {{ termos.membrosMin }} ativos sem tipo de sócio: pagam tudo normalmente.</p> }
          </nav>

          @if (tipo(); as t) {
            <section class="card bloco" [attr.aria-labelledby]="'is-' + t.id">
              <div>
                <h2 class="titulo" [id]="'is-' + t.id">{{ t.nome }}</h2>
                <p class="nota">Marque o que <strong>não</strong> deve ser descontado dos {{ termos.membrosMin }} deste tipo. O que não estiver marcado é cobrado normalmente. Vale a partir do próximo lançamento do mês.</p>
              </div>

              @if (proprios(d).length) {
                <fieldset class="grupo">
                  <legend>Convênios da própria entidade</legend>
                  @for (c of proprios(d); track c.id) {
                    <label class="opcao" [class.is-on]="marcados().has(c.id)">
                      <input type="checkbox" [checked]="marcados().has(c.id)" (change)="alternar(c.id)" />
                      <span class="opcao__nome">Não descontar <strong>{{ c.nome }}</strong></span>
                      <span class="opcao__valor">{{ c.valor | currency: 'BRL' }}</span>
                    </label>
                  }
                </fieldset>
              }
              @if (externos(d).length) {
                <fieldset class="grupo">
                  <legend>Convênios externos</legend>
                  @for (c of externos(d); track c.id) {
                    <label class="opcao" [class.is-on]="marcados().has(c.id)">
                      <input type="checkbox" [checked]="marcados().has(c.id)" (change)="alternar(c.id)" />
                      <span class="opcao__nome">Não descontar <strong>{{ c.nome }}</strong></span>
                      <span class="opcao__valor">{{ c.valor | currency: 'BRL' }}</span>
                    </label>
                  }
                </fieldset>
              }
              @if (d.convenios.length === 0) { <p class="nota">Nenhum convênio fixo ativo com valor no momento.</p> }
              <fieldset class="grupo">
                <legend>Planos de saúde</legend>
                <label class="opcao" [class.is-on]="planos()">
                  <input type="checkbox" [checked]="planos()" (change)="planos.set(!planos())" />
                  <span class="opcao__nome">Não descontar <strong>planos de saúde</strong>&nbsp;<span class="sub">(os planos com desconto pela associação; o {{ termos.membroMin }} paga direto ao plano)</span></span>
                </label>
              </fieldset>

              @if (t.valorIsento > 0 && !mudou()) {
                <p class="nota">Hoje deixam de ser descontados <strong>{{ t.valorIsento | currency: 'BRL' }}</strong> por mês dos {{ t.associadosAtivos }} {{ termos.membrosMin }} deste tipo (convênios).</p>
              }
              @if (aviso(); as a) { <app-alert tone="success">{{ a }}</app-alert> }
              @if (erro(); as m) { <app-alert tone="danger">{{ m }}</app-alert> }
              <div class="acoes">
                <button type="button" class="btn btn--primary btn--sm" (click)="salvar(t)" [disabled]="enviando() || !mudou()">
                  @if (enviando()) { <span class="spinner" aria-hidden="true"></span> Salvando… } @else { Salvar }
                </button>
                @if (mudou()) { <button type="button" class="btn btn--secondary btn--sm" (click)="descartar(t)" [disabled]="enviando()">Descartar</button> }
              </div>
            </section>
          }
        </div>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .isencoes { display: grid; grid-template-columns: 17rem minmax(0, 1fr); gap: var(--space-5); align-items: start; }
    .menu { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-4); ul { list-style: none; margin: 0; padding: 0; } }
    .menu__grupo { margin: 0 0 var(--space-2); font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--color-text-muted); }
    .menu__item { display: flex; flex-direction: column; width: 100%; padding: var(--space-2) var(--space-3); border: 0; border-radius: var(--radius-sm); background: none; font: inherit; font-size: var(--text-sm); text-align: left; color: var(--color-gray-700); cursor: pointer;
      &:hover { background: var(--color-gray-50); } &.is-active { background: var(--color-primary-soft); color: var(--color-primary-active); font-weight: 700; }
      &:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 1px; } }
    .menu__extra { font-size: var(--text-xs); font-weight: 400; color: var(--color-text-muted); }
    .menu__nota { margin: var(--space-3) 0 0; padding-top: var(--space-3); border-top: 1px solid var(--color-gray-100); font-size: var(--text-xs); color: var(--color-text-muted); }
    .bloco { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-5); }
    .titulo { margin: 0 0 var(--space-1); font-size: var(--text-lg); font-weight: 700; color: var(--color-navy-900); }
    .nota { margin: 0; font-size: var(--text-sm); color: var(--color-gray-600); }
    .sub { font-size: var(--text-xs); color: var(--color-text-muted); font-weight: 400; }
    .grupo { display: flex; flex-direction: column; gap: var(--space-2); margin: 0; padding: 0; border: 0;
      legend { margin-bottom: var(--space-2); padding: 0; font-size: var(--text-sm); font-weight: 700; color: var(--color-gray-700); } }
    .opcao { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-sm); cursor: pointer; font-size: var(--text-sm);
      &.is-on { border-color: var(--color-primary); background: var(--color-primary-soft); } input { flex: none; } }
    .opcao__nome { flex: 1; min-width: 0; }
    .opcao__valor { font-variant-numeric: tabular-nums; color: var(--color-gray-600); white-space: nowrap; }
    .acoes { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    @media (max-width: 56rem) { .isencoes { grid-template-columns: minmax(0, 1fr); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IsencoesTipo {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly termos = TERMOS;
  protected readonly total = totalIsencoes;
  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(CONFIGURACOES_API.isencoes)).pipe(map(toIsencoes)), this.tentar);
  /** Resposta do último salvar (atualiza contagens sem recarregar). */
  protected readonly dados = signal<Isencoes | null>(null);
  private readonly atual = computed(() => {
    const e = this.estado();
    return this.dados() ?? (e.status === 'ready' ? e.data : null);
  });
  protected readonly idTipo = linkedSignal<Isencoes | null, number | null>({
    source: this.atual,
    computation: (d, ant) => (ant?.value && d?.tipos.some((t) => t.id === ant.value) ? ant.value : (d?.tipos[0]?.id ?? null)),
  });
  protected readonly tipo = computed(() => this.atual()?.tipos.find((t) => t.id === this.idTipo()) ?? null);

  protected readonly marcados = signal<ReadonlySet<number>>(new Set());
  protected readonly planos = signal(false);
  protected readonly mudou = computed(() => {
    const t = this.tipo();
    if (!t) return false;
    const m = this.marcados();
    return this.planos() !== t.planosSaude || m.size !== t.convenios.length || t.convenios.some((c) => !m.has(c));
  });
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  constructor() {
    effect(() => {
      const t = this.tipo();
      untracked(() => {
        if (t) this.carregar(t);
      });
    });
  }

  private carregar(t: TipoIsencao): void {
    this.marcados.set(new Set(t.convenios));
    this.planos.set(t.planosSaude);
  }

  protected proprios(d: Isencoes) {
    return d.convenios.filter((c) => c.propria);
  }

  protected externos(d: Isencoes) {
    return d.convenios.filter((c) => !c.propria);
  }

  protected escolher(id: number): void {
    this.aviso.set(null);
    this.erro.set(null);
    this.idTipo.set(id);
  }

  protected alternar(id: number): void {
    this.marcados.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  protected descartar(t: TipoIsencao): void {
    this.carregar(t);
  }

  protected salvar(t: TipoIsencao): void {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.erro.set(null);
    this.aviso.set(null);
    this.http
      .put<unknown>(apiUrl(CONFIGURACOES_API.isencao(t.id)), corpoIsencao(this.marcados(), this.planos()))
      .pipe(map(toIsencoes), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.enviando.set(false);
          this.dados.set(d);
          this.aviso.set(`Salvo. Vale para os ${TERMOS.membrosMin} do tipo ${t.nome} a partir do próximo lançamento do mês.`);
        },
        error: (e: unknown) => {
          this.enviando.set(false);
          this.erro.set(erroUsuarios(e, 'salvar as isenções'));
        },
      });
  }

  protected recarregar(): void {
    this.dados.set(null);
    this.tentar.update((n) => n + 1);
  }
}
