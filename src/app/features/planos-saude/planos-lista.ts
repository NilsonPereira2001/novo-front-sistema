import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../core/config/terminologia';
import { apiUrl } from '../../core/http/api-url';
import { Icon } from '../../shared/components/icon/icon';
import { LoadError } from '../../shared/components/load-error/load-error';
import { Pagination } from '../../shared/components/pagination/pagination';
import { SearchField } from '../../shared/components/search-field/search-field';
import { loadFrom } from '../../shared/data/load-state';
import { formatarCnpj } from '../conveniadas/data/conveniadas-api';
import { PLANOS_API, nomePlano, paramsPlanos, rotuloCobranca, toPaginaPlanos } from './data/planos-saude-api';

/** Planos de saúde conveniados: operadoras/administradoras, quantos produtos e vidas, e quanto somam por mês. */
@Component({
  selector: 'app-planos-lista',
  imports: [CurrencyPipe, RouterLink, Icon, LoadError, Pagination, SearchField],
  template: `
    <header class="page-header">
      <div class="page-header__text">
        <p class="page-eyebrow">Financeiro</p>
        <h1 class="page-title">Planos de saúde</h1>
        <p class="page-subtitle">Planos conveniados com valores por faixa etária. Em uns a associação desconta do {{ termos.membroMin }} e paga o boleto; em outros o {{ termos.membroMin }} paga direto ao plano.</p>
      </div>
      <div class="page-header__actions">
        <a class="btn btn--primary" routerLink="/planos-saude/novo"><app-icon name="plus" /> Novo plano</a>
      </div>
    </header>

    <section class="card table-card">
      <div class="toolbar">
        <div class="filtros">
          <app-search-field class="busca" label="Buscar plano" placeholder="Nome, CNPJ ou registro ANS" [value]="filtro()" (valueChange)="mudar('filtro', $event)" (clear)="mudar('filtro', '')" />
          <div class="field">
            <label class="field__label" for="pl-cob">Cobrança</label>
            <select id="pl-cob" class="field__select" [value]="cobranca()" (change)="mudar('cobranca', valor($event))">
              <option value="">Todas</option>
              <option value="DESCONTO">Desconto pela associação</option>
              <option value="DIRETO">Pago direto ao plano</option>
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="pl-sit">Situação</label>
            <select id="pl-sit" class="field__select" [value]="situacao()" (change)="mudar('situacao', valor($event))">
              <option value="">Todos</option>
              <option value="ATIVO">Ativos</option>
              <option value="INATIVO">Inativos</option>
            </select>
          </div>
        </div>
      </div>
      @let e = estado();
      @if (e.status === 'error') {
        <app-load-error [kind]="e.kind" (retry)="recarregar()" />
      } @else if (e.status === 'loading') {
        <div class="lista-carregando" aria-busy="true">Carregando planos…</div>
      } @else if (e.data.itens.length === 0) {
        <div class="state">
          <span class="state__icon"><app-icon name="shield" /></span>
          <p class="state__title">{{ filtrando() ? 'Nada encontrado' : 'Nenhum plano cadastrado' }}</p>
          <p class="state__text">{{ filtrando() ? 'Ajuste a busca ou os filtros.' : 'Cadastre a operadora ou administradora, depois os produtos com os valores por faixa etária.' }}</p>
          @if (!filtrando()) { <a class="btn btn--primary" routerLink="/planos-saude/novo">Cadastrar plano</a> }
        </div>
      } @else {
        <div class="table-scroll">
          <table class="data-table">
            <caption class="sr-only">Planos de saúde</caption>
            <thead>
              <tr>
                <th scope="col">Plano</th>
                <th scope="col">Cobrança</th>
                <th scope="col" class="num">Produtos</th>
                <th scope="col" class="num">Vidas</th>
                <th scope="col" class="num">Valor mensal</th>
                <th scope="col">Situação</th>
                <th scope="col"><span class="sr-only">Abrir</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of e.data.itens; track p.id) {
                <tr>
                  <td>
                    <a class="cell-strong" [routerLink]="['/planos-saude', p.id]">{{ nome(p) }}</a>
                    <span class="sub">{{ p.tipoEmpresa === 'ADMINISTRADORA' ? 'Administradora' : 'Operadora' }}@if (p.ans) { · ANS {{ p.ans }} }@if (p.cnpj) { · {{ cnpj(p.cnpj) }} }</span>
                  </td>
                  <td><span class="selo" [class.selo--desconto]="p.cobranca === 'DESCONTO'" [class.selo--direto]="p.cobranca === 'DIRETO'">{{ rotulo(p.cobranca) }}</span></td>
                  <td class="num">{{ p.produtos }}</td>
                  <td class="num">{{ p.vidas }}</td>
                  <td class="num">
                    {{ p.valorMensal | currency: 'BRL' }}
                    <span class="sub">{{ p.cobranca === 'DESCONTO' ? 'descontado dos ' + termos.membrosMin : 'pago pelos ' + termos.membrosMin + ' ao plano' }}</span>
                  </td>
                  <td><span class="status" [attr.data-tone]="p.ativo ? 'success' : 'neutral'"><span class="status__dot"></span>{{ p.ativo ? 'Ativo' : 'Inativo' }}</span></td>
                  <td class="acoes"><a class="btn btn--secondary btn--sm" [routerLink]="['/planos-saude', p.id]">Abrir</a></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [page]="pagina()" [size]="tamanho()" [sizeOptions]="tamanhos" (sizeChange)="tamanho.set($event); pagina.set(0)" [total]="e.data.total" [totalPages]="totalPaginas()" itemLabel="planos" (pageChange)="pagina.set($event)" />
      }
    </section>
  `,
  styleUrl: './planos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanosListaPage {
  private readonly http = inject(HttpClient);
  protected readonly termos = TERMOS;
  protected readonly tamanhos = [20, 50, 100];
  protected readonly tamanho = signal(20);
  protected readonly filtro = signal('');
  protected readonly cobranca = signal('');
  protected readonly situacao = signal('');
  protected readonly pagina = signal(0);
  private readonly tentar = signal(0);
  protected readonly filtrando = computed(() => !!(this.filtro() || this.cobranca() || this.situacao()));
  private readonly consulta = computed(() => ({ f: { filtro: this.filtro(), cobranca: this.cobranca(), situacao: this.situacao() }, p: this.pagina(), t: this.tamanho() }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) => this.http.get<unknown>(apiUrl(PLANOS_API.planos), { params: paramsPlanos(c.f, c.p, c.t) }).pipe(map(toPaginaPlanos)),
    this.tentar,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.estado();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });
  protected readonly nome = nomePlano;
  protected readonly cnpj = formatarCnpj;
  protected readonly rotulo = rotuloCobranca;

  protected valor(ev: Event): string {
    return (ev.target as HTMLSelectElement).value;
  }

  protected mudar(campo: 'filtro' | 'cobranca' | 'situacao', v: string): void {
    ({ filtro: this.filtro, cobranca: this.cobranca, situacao: this.situacao })[campo].set(v);
    this.pagina.set(0);
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
