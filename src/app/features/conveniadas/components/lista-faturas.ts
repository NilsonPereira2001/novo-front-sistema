import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { loadFrom } from '../../../shared/data/load-state';
import { CONVENIADAS_API, dia, formatarCnpj, nomeCompetencia, paramsFaturas, seloFatura, toPaginaFaturas } from '../data/conveniadas-api';

/** Lista de faturas (todas, ou de uma empresa), com filtro de situação e competência. */
@Component({
  selector: 'app-lista-faturas',
  imports: [CurrencyPipe, DatePipe, RouterLink, Icon, LoadError, Pagination],
  template: `
    <section class="card table-card">
      <div class="toolbar">
        <div class="filtros">
          <div class="field">
            <label class="field__label" for="fat-status">Situação</label>
            <select id="fat-status" class="field__select" [value]="status()" (change)="mudarStatus($event)">
              <option value="">Todas</option>
              <option value="ABERTA">Em aberto</option>
              <option value="VENCIDA">Vencidas</option>
              <option value="PAGA">Pagas</option>
              <option value="CANCELADA">Canceladas</option>
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="fat-comp">Competência</label>
            <input id="fat-comp" class="field__input" type="month" [value]="competencia()" (change)="mudarCompetencia($event)" />
          </div>
        </div>
      </div>
      @let e = estado();
      @if (e.status === 'error') {
        <app-load-error [kind]="e.kind" (retry)="recarregar()" />
      } @else if (e.status === 'loading') {
        <div class="lista-carregando" aria-busy="true">Carregando faturas…</div>
      } @else if (e.data.itens.length === 0) {
        <div class="state">
          <span class="state__icon"><app-icon name="receipt" /></span>
          <p class="state__title">Nenhuma fatura</p>
          <p class="state__text">As faturas são geradas junto com o lançamento do mês, para as empresas com funcionários vinculados.</p>
        </div>
      } @else {
        <div class="table-scroll">
          <table class="data-table">
            <caption class="sr-only">Faturas de empresas conveniadas</caption>
            <thead>
              <tr>
                <th scope="col">Nº</th>
                @if (!idEmpresa()) { <th scope="col">Empresa</th> }
                <th scope="col">Competência</th>
                <th scope="col">Vencimento</th>
                <th scope="col" class="num">Funcionários</th>
                <th scope="col" class="num">Valor</th>
                <th scope="col">Situação</th>
                <th scope="col"><span class="sr-only">Abrir</span></th>
              </tr>
            </thead>
            <tbody>
              @for (f of e.data.itens; track f.id) {
                @let s = selo(f);
                <tr>
                  <td><a class="cell-strong" [routerLink]="['/conveniadas/faturas', f.id]">{{ f.id }}</a></td>
                  @if (!idEmpresa()) {
                    <td>{{ f.empresa }} @if (f.cnpj) { <span class="sub">{{ cnpj(f.cnpj) }}</span> }</td>
                  }
                  <td>{{ competenciaNome(f.competencia) }} @if (f.nsa) { <span class="sub">Lançamento NSA {{ f.nsa }}</span> }</td>
                  <td>{{ (data(f.vencimento) | date: 'dd/MM/yyyy') ?? '—' }}</td>
                  <td class="num">{{ f.funcionarios }}</td>
                  <td class="num forte">{{ f.valorTotal | currency: 'BRL' }}</td>
                  <td>
                    <span class="status" [attr.data-tone]="s.tom"><span class="status__dot"></span>{{ s.rotulo }}</span>
                    @if (f.dataPagamento) { <span class="sub">em {{ data(f.dataPagamento) | date: 'dd/MM/yyyy' }}</span> }
                  </td>
                  <td class="acoes"><a class="btn btn--secondary btn--sm" [routerLink]="['/conveniadas/faturas', f.id]">Abrir</a></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [page]="pagina()" [size]="tamanho()" [sizeOptions]="tamanhos" (sizeChange)="tamanho.set($event); pagina.set(0)" [total]="e.data.total" [totalPages]="totalPaginas()" itemLabel="faturas" (pageChange)="pagina.set($event)" />
      }
    </section>
  `,
  styleUrl: '../conveniadas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListaFaturas {
  readonly idEmpresa = input<number | null>(null);
  /** Aumente para recarregar de fora (ex.: depois de gerar faturas). */
  readonly versao = input(0);

  private readonly http = inject(HttpClient);
  protected readonly tamanhos = [20, 50, 100];
  protected readonly tamanho = signal(20);
  protected readonly status = signal('');
  protected readonly competencia = signal('');
  protected readonly pagina = signal(0);
  private readonly tentar = signal(0);

  private readonly consulta = computed(() => ({
    f: { empresa: this.idEmpresa(), status: this.status(), competencia: this.competencia() },
    p: this.pagina(),
    t: this.tamanho(),
    v: this.versao(),
  }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) => this.http.get<unknown>(apiUrl(CONVENIADAS_API.faturas), { params: paramsFaturas(c.f, c.p, c.t) }).pipe(map(toPaginaFaturas)),
    this.tentar,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.estado();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });

  protected readonly selo = seloFatura;
  protected readonly data = dia;
  protected readonly cnpj = formatarCnpj;
  protected readonly competenciaNome = nomeCompetencia;

  protected mudarStatus(ev: Event): void {
    this.status.set((ev.target as HTMLSelectElement).value);
    this.pagina.set(0);
  }

  protected mudarCompetencia(ev: Event): void {
    this.competencia.set((ev.target as HTMLInputElement).value);
    this.pagina.set(0);
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
