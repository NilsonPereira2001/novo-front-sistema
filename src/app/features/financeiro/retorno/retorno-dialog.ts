import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { Analise, RETORNO_API, SITUACOES, corpoArquivo, dataBr, problemaArquivo, seloSituacao, toAnalise, toImportado } from './data/retorno-api';

/**
 * Importa o retorno do débito em conta da Caixa (SIACC 150): escolhe o arquivo, mostra o que vai acontecer
 * e só grava depois da confirmação.
 */
@Component({
  selector: 'app-retorno-dialog',
  imports: [CurrencyPipe, RouterLink, Alert, Dialog],
  template: `
    <app-dialog [open]="open()" titulo="Importar retorno da Caixa" size="wide" (closed)="fechar()">
      <div class="form">
        @if (!analise()) {
          <p class="nota">Escolha o arquivo de retorno do débito em conta (SIACC 150) baixado da Caixa. Antes de gravar, o sistema mostra o que foi debitado e o que voltou.</p>
          <div class="field">
            <label class="field__label" for="ret-arq">Arquivo de retorno</label>
            <input id="ret-arq" class="field__input" type="file" accept=".txt,.ret,.TXT,.RET,text/plain" (change)="escolher($event)" />
          </div>
        } @else {
          @let a = analise()!;
          <div class="resumo">
            <div><span class="rotulo">Arquivo</span><strong>{{ a.nomeArquivo }}</strong></div>
            <div><span class="rotulo">NSA Caixa</span><strong>{{ a.nsa }}</strong></div>
            <div><span class="rotulo">Movimento</span><strong>{{ data(a.dataMovimento) }}</strong></div>
            <div><span class="rotulo">Debitado</span><strong>{{ a.valorDebitado | currency: 'BRL' }}</strong></div>
            <div><span class="rotulo">Não debitado</span><strong>{{ a.valorNaoDebitado | currency: 'BRL' }}</strong></div>
          </div>
          @if (importado()) {
            <app-alert tone="success">Retorno importado. {{ pagos() }} débito(s) baixado(s) como pago(s).</app-alert>
          } @else if (a.jaImportado) {
            <app-alert tone="warning">Este arquivo já foi importado. Nada será gravado de novo.</app-alert>
          }
          @if (a.acatado && a.itens.length === 0) {
            <app-alert tone="success">Confirmação da Caixa: arquivo de remessa NSA {{ a.nsa }} recebido e acatado.</app-alert>
          }
          @for (p of a.problemas; track $index) { <app-alert tone="warning">{{ p }}</app-alert> }
          @if (a.itens.length > 0) {
            <ul class="chips" aria-label="Resumo por situação">
              @for (s of situacoes; track s.key) {
                @if (a.porSituacao[s.key]) { <li><span class="status" [attr.data-tone]="s.tom"><span class="status__dot"></span>{{ importado() ? s.feito : s.previa }}: {{ a.porSituacao[s.key] }}</span></li> }
              }
            </ul>
            <div class="table-scroll tabela">
              <table class="data-table">
                <caption class="sr-only">Débitos do retorno</caption>
                <thead><tr><th scope="col">Associado</th><th scope="col">Débito</th><th scope="col" class="num">Valor</th><th scope="col">Retorno da Caixa</th><th scope="col">Situação</th></tr></thead>
                <tbody>
                  @for (i of a.itens; track i.linha) {
                    @let s = selo(i.situacao);
                    <tr>
                      <td>@if (i.idPessoa) { <a class="link-plain" [routerLink]="['/pessoas', i.idPessoa]" (click)="fechar()">{{ i.nome }}</a> } @else { {{ i.nome ?? '—' }} }</td>
                      <td>{{ i.debito ?? '—' }}</td>
                      <td class="num">{{ i.valor | currency: 'BRL' }}</td>
                      <td><span class="sub">{{ i.codigo }} · {{ data(i.data) }}</span>{{ i.descricao }}</td>
                      <td><span class="status" [attr.data-tone]="s.tom"><span class="status__dot"></span>{{ s.nome }}</span></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @if (a.optantes.length > 0) {
            <p class="nota"><strong>Cadastro de optantes feito pela Caixa ({{ a.optantes.length }}):</strong>
              @for (o of a.optantes; track o.linha; let ultimo = $last) { {{ o.movimento }} {{ o.nome ?? o.identificacao }} (ag. {{ o.agencia }}, conta {{ o.conta }}){{ ultimo ? '.' : ';' }} }
            </p>
          }
        }
        @if (erro(); as e) { <app-alert tone="danger">{{ e }}</app-alert> }
        <div class="form-actions">
          @if (importado()) {
            <button type="button" class="btn btn--primary" (click)="fechar()">Concluir</button>
          } @else if (analise(); as a) {
            <button type="button" class="btn btn--secondary" [disabled]="ocupado()" (click)="reiniciar()">Outro arquivo</button>
            <button type="button" class="btn btn--primary" [disabled]="ocupado() || a.jaImportado || !a.convenioConfere" (click)="importar()">
              {{ ocupado() ? 'Importando…' : podeBaixar() ? 'Importar e baixar ' + pagos() + ' débito(s)' : 'Importar' }}
            </button>
          } @else {
            <button type="button" class="btn btn--secondary" [disabled]="ocupado()" (click)="fechar()">Voltar</button>
            <button type="button" class="btn btn--primary" [disabled]="ocupado() || !arquivo()" (click)="analisar()">{{ ocupado() ? 'Lendo…' : 'Ler arquivo' }}</button>
          }
        </div>
      </div>
    </app-dialog>
  `,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); font-size: var(--text-sm); }
    .nota { margin: 0; color: var(--color-text-muted); }
    .resumo { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--space-3); padding: var(--space-3) var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-sm);
      div { display: flex; flex-direction: column; gap: 2px; min-width: 0; } strong { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; } }
    .rotulo { font-size: var(--text-xs); font-weight: 700; color: var(--color-text-muted); }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin: 0; padding: 0; list-style: none; }
    .tabela { max-height: 22rem; overflow: auto; border: 1px solid var(--color-border); border-radius: var(--radius-sm); }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .sub { display: block; font-size: var(--text-xs); color: var(--color-text-muted); }
    .form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-3); }
    .link-plain { color: inherit; }
    @media (max-width: 48rem) { .resumo { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetornoDialog {
  readonly open = input(false);
  readonly closed = output<void>();
  /** Emite depois de importar, para a tela recarregar. */
  readonly importou = output<void>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly situacoes = SITUACOES;
  protected readonly data = dataBr;

  protected readonly arquivo = signal<File | null>(null);
  protected readonly analise = signal<Analise | null>(null);
  protected readonly importado = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly pagos = computed(() => this.analise()?.porSituacao['PAGO'] ?? 0);
  protected readonly podeBaixar = computed(() => this.pagos() > 0);

  constructor() {
    effect(() => {
      if (this.open()) this.reiniciar();
    });
  }

  protected selo(s: string) {
    return seloSituacao(s, this.importado());
  }

  protected escolher(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0] ?? null;
    this.erro.set(f ? problemaArquivo(f) : null);
    this.arquivo.set(f && !problemaArquivo(f) ? f : null);
  }

  protected analisar(): void {
    const f = this.arquivo();
    if (!f || this.ocupado()) return;
    this.ocupado.set(true);
    this.erro.set(null);
    this.http
      .post<unknown>(apiUrl(RETORNO_API.analise), corpoArquivo(f))
      .pipe(map(toAnalise), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (a) => {
          this.ocupado.set(false);
          this.analise.set(a);
        },
        error: (e: unknown) => {
          this.ocupado.set(false);
          this.erro.set(erroUsuarios(e, 'ler o arquivo'));
        },
      });
  }

  protected importar(): void {
    const f = this.arquivo();
    if (!f || this.ocupado()) return;
    this.ocupado.set(true);
    this.erro.set(null);
    this.http
      .post<unknown>(apiUrl(RETORNO_API.importar), corpoArquivo(f))
      .pipe(map(toImportado), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.ocupado.set(false);
          this.analise.set(r.analise);
          this.importado.set(true);
          this.importou.emit();
        },
        error: (e: unknown) => {
          this.ocupado.set(false);
          this.erro.set(erroUsuarios(e, 'importar o retorno'));
        },
      });
  }

  protected reiniciar(): void {
    this.arquivo.set(null);
    this.analise.set(null);
    this.importado.set(false);
    this.erro.set(null);
  }

  protected fechar(): void {
    if (!this.ocupado()) this.closed.emit();
  }
}
