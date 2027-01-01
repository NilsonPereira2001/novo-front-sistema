import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { loadFrom } from '../../../shared/data/load-state';
import { CONVENIADAS_API, dia, formatarCnpj, nomeEmpresa, paramsEmpresas, toPaginaEmpresas } from '../data/conveniadas-api';

/** Empresas conveniadas: quem tem contrato, quantos funcionários associados e quanto deve. */
@Component({
  selector: 'app-empresas-conveniadas',
  imports: [CurrencyPipe, DatePipe, RouterLink, Icon, LoadError, Pagination, SearchField],
  template: `
    <header class="page-header">
      <div class="page-header__text">
        <p class="page-eyebrow">Financeiro</p>
        <h1 class="page-title">Empresas conveniadas</h1>
        <p class="page-subtitle">
          Empresas com contrato: os funcionários se associam, a empresa paga a fatura com o total e desconta de cada um.
        </p>
      </div>
      <div class="page-header__actions">
        <a class="btn btn--secondary" routerLink="/conveniadas/faturas"><app-icon name="receipt" /> Faturas</a>
        <a class="btn btn--primary" routerLink="/conveniadas/empresas/nova"><app-icon name="plus" /> Nova empresa</a>
      </div>
    </header>

    <section class="card table-card">
      <div class="toolbar">
        <div class="filtros">
          <app-search-field class="busca" label="Buscar empresa" placeholder="Razão social, nome fantasia ou CNPJ" [value]="filtro()" (valueChange)="buscar($event)" (clear)="buscar('')" />
          <div class="field">
            <label class="field__label" for="emp-sit">Situação</label>
            <select id="emp-sit" class="field__select" [value]="situacao()" (change)="mudarSituacao($event)">
              <option value="">Todas</option>
              <option value="ATIVA">Convênio ativo</option>
              <option value="ENCERRADA">Encerrado</option>
            </select>
          </div>
        </div>
      </div>
      @let e = estado();
      @if (e.status === 'error') {
        <app-load-error [kind]="e.kind" (retry)="recarregar()" />
      } @else if (e.status === 'loading') {
        <div class="lista-carregando" aria-busy="true">Carregando empresas…</div>
      } @else if (e.data.itens.length === 0) {
        <div class="state">
          <span class="state__icon"><app-icon name="building" /></span>
          <p class="state__title">{{ filtro() || situacao() ? 'Nada encontrado' : 'Nenhuma empresa conveniada' }}</p>
          <p class="state__text">{{ filtro() || situacao() ? 'Ajuste a busca ou a situação.' : 'Cadastre a empresa e depois vincule os funcionários que são ' + termos.membrosMin + '.' }}</p>
          @if (!filtro() && !situacao()) { <a class="btn btn--primary" routerLink="/conveniadas/empresas/nova">Cadastrar empresa</a> }
        </div>
      } @else {
        <div class="table-scroll">
          <table class="data-table">
            <caption class="sr-only">Empresas conveniadas</caption>
            <thead>
              <tr>
                <th scope="col">Empresa</th>
                <th scope="col">Convênio</th>
                <th scope="col" class="num">Funcionários</th>
                <th scope="col" class="num">Em aberto</th>
                <th scope="col">Situação</th>
                <th scope="col"><span class="sr-only">Abrir</span></th>
              </tr>
            </thead>
            <tbody>
              @for (x of e.data.itens; track x.id) {
                <tr>
                  <td>
                    <a class="cell-strong" [routerLink]="['/conveniadas/empresas', x.id]">{{ nome(x) }}</a>
                    <span class="sub">@if (x.nomeFantasia && x.nomeFantasia !== x.razaoSocial) { {{ x.razaoSocial }} · } {{ cnpj(x.cnpj) }}</span>
                  </td>
                  <td>
                    desde {{ (data(x.dataInicio) | date: 'dd/MM/yyyy') ?? '—' }}
                    <span class="sub">{{ x.fimIndeterminado || !x.dataFim ? 'prazo indeterminado' : 'até ' + (data(x.dataFim) | date: 'dd/MM/yyyy') }}</span>
                  </td>
                  <td class="num">{{ x.funcionarios }}</td>
                  <td class="num">
                    @if (x.faturasAbertas > 0) {
                      <span class="forte">{{ x.valorEmAberto | currency: 'BRL' }}</span>
                      <span class="sub">{{ x.faturasAbertas }} {{ x.faturasAbertas === 1 ? 'fatura' : 'faturas' }}</span>
                    } @else { — }
                  </td>
                  <td><span class="status" [attr.data-tone]="x.situacao === 'ATIVA' ? 'success' : 'neutral'"><span class="status__dot"></span>{{ x.situacao === 'ATIVA' ? 'Ativo' : 'Encerrado' }}</span></td>
                  <td class="acoes"><a class="btn btn--secondary btn--sm" [routerLink]="['/conveniadas/empresas', x.id]">Abrir</a></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [page]="pagina()" [size]="tamanho()" [sizeOptions]="tamanhos" (sizeChange)="tamanho.set($event); pagina.set(0)" [total]="e.data.total" [totalPages]="totalPaginas()" itemLabel="empresas" (pageChange)="pagina.set($event)" />
      }
    </section>
  `,
  styleUrl: '../conveniadas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmpresasConveniadasPage {
  private readonly http = inject(HttpClient);
  protected readonly termos = TERMOS;
  protected readonly tamanhos = [20, 50, 100];
  protected readonly tamanho = signal(20);
  protected readonly filtro = signal('');
  protected readonly situacao = signal('');
  protected readonly pagina = signal(0);
  private readonly tentar = signal(0);
  private readonly consulta = computed(() => ({ f: this.filtro(), s: this.situacao(), p: this.pagina(), t: this.tamanho() }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) => this.http.get<unknown>(apiUrl(CONVENIADAS_API.empresas), { params: paramsEmpresas(c.f, c.s, c.p, c.t) }).pipe(map(toPaginaEmpresas)),
    this.tentar,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.estado();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });
  protected readonly nome = nomeEmpresa;
  protected readonly cnpj = formatarCnpj;
  protected readonly data = dia;

  protected buscar(t: string): void {
    this.filtro.set(t);
    this.pagina.set(0);
  }

  protected mudarSituacao(ev: Event): void {
    this.situacao.set((ev.target as HTMLSelectElement).value);
    this.pagina.set(0);
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
