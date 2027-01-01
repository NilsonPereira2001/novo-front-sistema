import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { ItemRetorno, RETORNO_API, dataBr, paramsLista, seloSituacao, toItens, toPaginaRetornos } from './data/retorno-api';
import { RetornoDialog } from './retorno-dialog';

/** Financeiro › Retornos da Caixa: importar o retorno do débito em conta (SIACC 150) e ver os já importados. */
@Component({
  selector: 'app-retornos-lista',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Icon, LoadError, Pagination, RetornoDialog],
  template: `
    <header class="page-header">
      <div class="page-header__text">
        <p class="page-eyebrow">Financeiro</p>
        <h1 class="page-title">Retornos da Caixa</h1>
        <p class="page-subtitle">Retorno do débito em conta (SIACC 150): os débitos que a Caixa debitou ficam pagos; os recusados continuam em aberto com o motivo.</p>
      </div>
      <div class="page-header__actions">
        <button type="button" class="btn btn--primary" (click)="importando.set(true)"><app-icon name="upload" /> Importar retorno</button>
      </div>
    </header>

    <section class="card table-card">
      @let e = estado();
      @if (e.status === 'error') {
        <app-load-error [kind]="e.kind" (retry)="recarregar()" />
      } @else if (e.status === 'loading') {
        <div class="lista-carregando" aria-busy="true">Carregando…</div>
      } @else if (e.data.itens.length === 0) {
        <div class="state">
          <span class="state__icon"><app-icon name="inbox" /></span>
          <p class="state__title">Nenhum retorno importado</p>
          <p class="state__text">Depois de enviar a remessa, baixe o retorno da Caixa e importe aqui.</p>
        </div>
      } @else {
        <div class="table-scroll">
          <table class="data-table">
            <caption class="sr-only">Retornos importados</caption>
            <thead><tr><th scope="col">Arquivo</th><th scope="col">Importado</th><th scope="col">Lançamento</th><th scope="col" class="num">Pagos</th><th scope="col" class="num">Não debitados</th><th scope="col" class="num">Outros</th><th scope="col"><span class="sr-only">Detalhes</span></th></tr></thead>
            <tbody>
              @for (a of e.data.itens; track a.id) {
                <tr>
                  <td><span class="cell-strong">{{ a.nome }}</span><span class="sub">{{ a.tipo === 'RETORNO' ? 'Retorno' : a.tipo === 'CONFIRMAÇÃO' ? 'Confirmação de recebimento' : 'Cadastro de optantes' }} · NSA Caixa {{ a.nsa }}</span></td>
                  <td>{{ a.dataGeracao | date: 'dd/MM/yyyy HH:mm' }}@if (a.usuario) { <span class="sub">{{ a.usuario }}</span> }</td>
                  <td>@if (a.idLancamento) { <a class="link-plain" [routerLink]="['/financeiro/lancamentos', a.idLancamento]">NSA {{ a.nsaLancamento }}</a> } @else { — }</td>
                  <td class="num">{{ a.pagos }}</td>
                  <td class="num">{{ a.recusados }}</td>
                  <td class="num">{{ a.outros }}</td>
                  <td class="acoes">
                    @if (a.tipo === 'RETORNO') {
                      <button type="button" class="btn btn--secondary btn--sm" [attr.aria-expanded]="aberto() === a.id" (click)="alternar(a.id)">{{ aberto() === a.id ? 'Ocultar' : 'Detalhes' }}</button>
                    }
                  </td>
                </tr>
                @if (aberto() === a.id) {
                  <tr class="detalhe">
                    <td colspan="7">
                      @if (erroItens(); as er) { <app-alert tone="danger">{{ er }}</app-alert> }
                      @else if (!itens()) { <p class="sub">Carregando…</p> }
                      @else {
                        <table class="data-table interna">
                          <caption class="sr-only">Registros do retorno {{ a.nome }}</caption>
                          <thead><tr><th scope="col">Associado</th><th scope="col">Débito</th><th scope="col" class="num">Valor</th><th scope="col">Retorno</th><th scope="col">Situação</th></tr></thead>
                          <tbody>
                            @for (i of itens(); track i.linha) {
                              @let s = selo(i.situacao);
                              <tr>
                                <td>@if (i.idPessoa) { <a class="link-plain" [routerLink]="['/pessoas', i.idPessoa]">{{ i.nome }}</a> } @else { {{ i.nome ?? '—' }} }</td>
                                <td>{{ i.debito ?? '—' }}</td>
                                <td class="num">{{ i.valor | currency: 'BRL' }}</td>
                                <td><span class="sub">{{ i.codigo }} · {{ data(i.data) }}</span>{{ i.descricao }}</td>
                                <td><span class="status" [attr.data-tone]="s.tom"><span class="status__dot"></span>{{ s.nome }}</span></td>
                              </tr>
                            }
                          </tbody>
                        </table>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
        <app-pagination [page]="pagina()" [size]="tamanho()" [sizeOptions]="[20, 50]" (sizeChange)="tamanho.set($event); pagina.set(0)" [total]="e.data.total" [totalPages]="totalPaginas()" itemLabel="retornos" (pageChange)="pagina.set($event)" />
      }
    </section>

    <app-retorno-dialog [open]="importando()" (closed)="importando.set(false)" (importou)="recarregar()" />
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--space-5); }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .sub { display: block; font-size: var(--text-xs); color: var(--color-text-muted); }
    .acoes { text-align: right; }
    .link-plain { color: inherit; }
    .detalhe > td { background: var(--color-gray-50); padding: var(--space-3) var(--space-4); }
    .interna { background: var(--color-surface, #fff); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetornosListaPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly data = dataBr;
  protected readonly pagina = signal(0);
  protected readonly tamanho = signal(20);
  private readonly tentar = signal(0);
  protected readonly importando = signal(false);
  private readonly consulta = computed(() => ({ p: this.pagina(), t: this.tamanho() }));
  protected readonly estado = loadFrom(this.consulta, (c) => this.http.get<unknown>(apiUrl(RETORNO_API.lista), { params: paramsLista(c.p, c.t) }).pipe(map(toPaginaRetornos)), this.tentar);
  protected readonly totalPaginas = computed(() => {
    const e = this.estado();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });
  protected readonly aberto = signal<number | null>(null);
  protected readonly itens = signal<ItemRetorno[] | null>(null);
  protected readonly erroItens = signal<string | null>(null);

  protected selo(s: string) {
    return seloSituacao(s, true);
  }

  protected alternar(id: number): void {
    if (this.aberto() === id) return this.aberto.set(null);
    this.aberto.set(id);
    this.itens.set(null);
    this.erroItens.set(null);
    this.http
      .get<unknown>(apiUrl(RETORNO_API.itens(id)))
      .pipe(map(toItens), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (l) => this.aberto() === id && this.itens.set(l),
        error: (e: unknown) => this.erroItens.set(erroUsuarios(e, 'carregar o retorno')),
      });
  }

  protected recarregar(): void {
    this.aberto.set(null);
    this.tentar.update((n) => n + 1);
  }
}
