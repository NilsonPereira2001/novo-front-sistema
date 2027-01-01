import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { FinancasExportar } from '../../financas/components/exportar';
import { Conta, FINANCAS_API, toContas } from '../../financas/data/financas-api';
import { nomeCompetencia } from '../../conveniadas/data/conveniadas-api';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { Conferencia, PLANOS_API, Plano, competenciaParam, mesAtual, toConferencia } from '../data/planos-saude-api';

/**
 * Conferência do boleto do mês (planos com desconto): vidas e valores pelas faixas, o que foi
 * descontado dos associados e o lançamento do boleto como conta a pagar em Finanças.
 */
@Component({
  selector: 'app-conferencia-plano',
  imports: [CurrencyPipe, RouterLink, Alert, Dialog, Icon, LoadError, FinancasExportar],
  template: `
    <section class="card bloco">
      <div class="toolbar-inline">
        <div class="field" style="margin: 0">
          <label class="field__label" for="cf-mes">Competência</label>
          <input id="cf-mes" class="field__input" type="month" [value]="mes()" (change)="mes.set(valor($event))" />
        </div>
        <app-financas-exportar [caminho]="caminhoArquivo()" [params]="params()" nome="plano-saude" />
      </div>
      <p class="nota">O boleto deve trazer as vidas ativas no mês com o valor da faixa da idade no dia 1º. Compare com o que foi descontado dos {{ termos.membrosMin }} no lançamento do mês.</p>
    </section>

    @let e = estado();
    @if (e.status === 'error') {
      <section class="card"><app-load-error [kind]="e.kind" (retry)="recarregar()" /></section>
    } @else if (e.status === 'loading') {
      <section class="card"><div class="lista-carregando" aria-busy="true">Calculando…</div></section>
    } @else {
      @let c = e.data;
      @if (aviso(); as a) { <app-alert tone="success">{{ a }}</app-alert> }
      <section class="tiles tiles--4" aria-label="Resumo da competência">
        <article class="tile card"><p class="tile__rotulo">Vidas</p><p class="tile__valor">{{ c.vidas }}</p><p class="tile__sub">{{ competencia(c.competencia) }}</p></article>
        <article class="tile card"><p class="tile__rotulo">Pelas faixas</p><p class="tile__valor">{{ c.total | currency: 'BRL' }}</p><p class="tile__sub">o que o boleto deve trazer</p></article>
        <article class="tile card">
          <p class="tile__rotulo">Descontado dos {{ termos.membrosMin }}</p>
          <p class="tile__valor">{{ c.descontado | currency: 'BRL' }}</p>
          <p class="tile__sub">@if (diferenca(c) !== 0) { <span class="diferenca">diferença de {{ diferenca(c) | currency: 'BRL' }}</span> } @else { bate com as faixas }</p>
        </article>
        <article class="tile card">
          <p class="tile__rotulo">Boleto em Finanças</p>
          @if (c.idContaPagar) {
            <p class="tile__valor">{{ c.valorContaPagar | currency: 'BRL' }}</p>
            <p class="tile__sub"><a routerLink="/financas/lancamentos">lançado em contas a pagar</a></p>
          } @else {
            <p class="tile__valor">—</p>
            <p class="tile__sub"><button type="button" class="link-button" (click)="abrirConta(c)" [disabled]="c.vidas === 0">Lançar conta a pagar</button></p>
          }
        </article>
      </section>

      <section class="card table-card">
        @if (c.linhas.length === 0) {
          <div class="state">
            <span class="state__icon"><app-icon name="users" /></span>
            <p class="state__title">Nenhuma vida nesta competência</p>
          </div>
        } @else {
          <div class="table-scroll">
            <table class="data-table">
              <caption class="sr-only">Vidas e valores da competência</caption>
              <thead><tr><th scope="col">Titular</th><th scope="col">Beneficiário</th><th scope="col">Vínculo</th><th scope="col">Produto</th><th scope="col" class="num">Idade</th><th scope="col" class="num">Valor</th></tr></thead>
              <tbody>
                @for (l of c.linhas; track $index) {
                  <tr>
                    <td>{{ l.titular ?? '—' }}</td>
                    <td>{{ l.nome ?? '—' }} <span class="sub">{{ l.cpf ?? '' }}</span></td>
                    <td>{{ l.vinculo === 'DEPENDENTE' ? 'Dependente' : 'Titular' }}</td>
                    <td>{{ l.produto ?? '—' }}</td>
                    <td class="num">{{ l.idade ?? '—' }}</td>
                    <td class="num">@if (l.valor !== null) { {{ l.valor | currency: 'BRL' }} } @else { <span class="sub">sem faixa</span> }</td>
                  </tr>
                }
              </tbody>
              <tfoot><tr><th scope="row" colspan="5">Total</th><td class="num">{{ c.total | currency: 'BRL' }}</td></tr></tfoot>
            </table>
          </div>
        }
      </section>

      <app-dialog [open]="contaAberta()" titulo="Lançar o boleto em Finanças" (closed)="fecharConta()">
        <div class="form">
          <p class="nota">Cria a conta a pagar de {{ competencia(c.competencia) }} para {{ plano().nomeFantasia || plano().nome }}. Confira o valor com o boleto recebido.</p>
          <div class="grade-2c">
            <div class="field">
              <label class="field__label" for="cp-valor">Valor do boleto (R$)</label>
              <input id="cp-valor" class="field__input" type="number" min="0" step="0.01" inputmode="decimal" [value]="valorBoleto() ?? ''" (input)="valorBoleto.set(numero($event))" />
            </div>
            <div class="field">
              <label class="field__label" for="cp-venc">Vencimento</label>
              <input id="cp-venc" class="field__input" type="date" [value]="vencimento()" (input)="vencimento.set(valor($event))" />
            </div>
            <div class="field">
              <label class="field__label" for="cp-conta">Conta de pagamento</label>
              <select id="cp-conta" class="field__select" (change)="idConta.set(+valor($event) || null)">
                <option value="">Definir na baixa</option>
                @for (k of contas(); track k.id) { <option [value]="k.id">{{ k.nome }}</option> }
              </select>
            </div>
          </div>
          @if (valorBoleto() !== null && valorBoleto() !== c.total) { <app-alert tone="warning">O valor difere do calculado pelas faixas ({{ c.total | currency: 'BRL' }}).</app-alert> }
          @if (erro(); as m) { <app-alert tone="danger">{{ m }}</app-alert> }
        </div>
        <div dialog-actions>
          <button type="button" class="btn btn--secondary btn--sm" (click)="fecharConta()" [disabled]="enviando()">Cancelar</button>
          <button type="button" class="btn btn--primary btn--sm" (click)="lancar()" [disabled]="enviando()">
            @if (enviando()) { <span class="spinner" aria-hidden="true"></span> } Lançar conta a pagar
          </button>
        </div>
      </app-dialog>
    }
  `,
  styleUrl: '../planos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConferenciaPlano {
  readonly plano = input.required<Plano>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly termos = TERMOS;
  protected readonly competencia = nomeCompetencia;
  protected readonly mes = signal(mesAtual());
  protected readonly params = computed(() => new HttpParams().set('competencia', competenciaParam(this.mes())));
  protected readonly caminhoArquivo = computed(() => PLANOS_API.conferenciaArquivo(this.plano().id));
  private readonly tentar = signal(0);
  private readonly atualizada = signal<Conferencia | null>(null);
  private readonly consulta = computed(() => ({ id: this.plano().id, m: this.mes() }));
  private readonly carregada = loadFrom(
    this.consulta,
    (c) => this.http.get<unknown>(apiUrl(PLANOS_API.conferencia(c.id)), { params: new HttpParams().set('competencia', competenciaParam(c.m)) }).pipe(map(toConferencia)),
    this.tentar,
  );
  protected readonly estado = computed(() => {
    const e = this.carregada();
    const a = this.atualizada();
    return a && e.status === 'ready' && a.competencia === e.data.competencia ? { status: 'ready' as const, data: a } : e;
  });
  protected readonly contas = toSignal(
    this.http.get<unknown>(apiUrl(FINANCAS_API.contas)).pipe(
      map((b) => toContas(b).filter((c: Conta) => c.ativa)),
      catchError(() => of<Conta[]>([])),
    ),
    { initialValue: [] as Conta[] },
  );

  protected readonly contaAberta = signal(false);
  protected readonly valorBoleto = signal<number | null>(null);
  protected readonly vencimento = signal('');
  protected readonly idConta = signal<number | null>(null);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  protected diferenca(c: Conferencia): number {
    return Math.round((c.descontado - c.total) * 100) / 100;
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  protected numero(ev: Event): number | null {
    const t = (ev.target as HTMLInputElement).value;
    const n = Number(t);
    return t === '' || !Number.isFinite(n) ? null : n;
  }

  protected abrirConta(c: Conferencia): void {
    const dia = Math.min(this.plano().diaVencimento ?? 10, 28);
    this.valorBoleto.set(c.total);
    this.vencimento.set(`${this.mes()}-${String(dia).padStart(2, '0')}`);
    this.idConta.set(null);
    this.erro.set(null);
    this.contaAberta.set(true);
  }

  protected fecharConta(): void {
    if (!this.enviando()) this.contaAberta.set(false);
  }

  protected lancar(): void {
    if (this.enviando()) return;
    if (!this.valorBoleto() || this.valorBoleto()! <= 0) return this.erro.set('Informe o valor do boleto.');
    this.enviando.set(true);
    this.erro.set(null);
    this.http
      .post<unknown>(apiUrl(PLANOS_API.contaPagar(this.plano().id)), {
        competencia: competenciaParam(this.mes()),
        valor: this.valorBoleto(),
        vencimento: this.vencimento() || null,
        idConta: this.idConta(),
      })
      .pipe(map(toConferencia), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (c) => {
          this.enviando.set(false);
          this.contaAberta.set(false);
          this.atualizada.set(c);
          this.aviso.set('Boleto lançado em Finanças como conta a pagar.');
        },
        error: (e: unknown) => {
          this.enviando.set(false);
          this.erro.set(erroUsuarios(e, 'lançar o boleto'));
        },
      });
  }

  protected recarregar(): void {
    this.atualizada.set(null);
    this.tentar.update((n) => n + 1);
  }
}
