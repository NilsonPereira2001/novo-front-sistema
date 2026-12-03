import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { hojeIso } from '../../../shared/utils/datas';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { FINANCAS_API, Movimento, OpcoesFinancas, lerValor, toMovimento, toMovimentos, valorParaCampo } from '../data/financas-api';

export type AcaoMovimento = 'baixa' | 'cancelar';

/**
 * Baixa (pagar/receber: data, valor pago, conta e forma) ou cancelamento (motivo; parcelas
 * seguintes em aberto opcionalmente). Nada é apagado: o cancelado fica com o motivo.
 */
@Component({
  selector: 'app-baixa-dialog',
  imports: [CurrencyPipe, DatePipe, Alert, Dialog],
  template: `
    <app-dialog [titulo]="titulo()" [open]="open()" (closed)="fechar()">
      @if (movimento(); as m) {
        <div class="form">
          <p class="resumo">
            <strong>{{ m.descricao }}</strong>@if (m.parcela) { ({{ m.parcela }}/{{ m.totalParcelas }}) }<br />
            {{ m.valor | currency: 'BRL' }} · vence {{ dia(m.dataVencimento) | date: 'dd/MM/yyyy' }}@if (m.fornecedor) { · {{ m.fornecedor }} }
          </p>

          @if (acao() === 'baixa') {
            <div class="grade">
              <div class="field">
                <label class="field__label" for="bx-data">{{ m.tipo === 'RECEITA' ? 'Recebido em' : 'Pago em' }}</label>
                <input id="bx-data" class="field__input" type="date" [max]="hoje" [value]="data()" (input)="data.set(valor($event))" />
              </div>
              <div class="field">
                <label class="field__label" for="bx-valor">Valor {{ m.tipo === 'RECEITA' ? 'recebido' : 'pago' }} (R$)</label>
                <input id="bx-valor" class="field__input num" type="text" inputmode="decimal" [value]="valorPago()" (input)="valorPago.set(valor($event))" aria-describedby="bx-valor-ajuda" />
                <p class="field__hint" id="bx-valor-ajuda">Com juros ou desconto, informe o valor efetivo.</p>
              </div>
              <div class="field">
                <label class="field__label" for="bx-conta">Conta</label>
                <select id="bx-conta" class="field__select" (change)="conta.set(idDe($event))">
                  <option [value]="''" [selected]="conta() === null">Escolha…</option>
                  @for (c of contas(); track c.id) { <option [value]="c.id" [selected]="conta() === c.id">{{ c.nome }}</option> }
                </select>
              </div>
              <div class="field">
                <label class="field__label" for="bx-forma">Forma</label>
                <select id="bx-forma" class="field__select" (change)="forma.set(idDe($event))">
                  <option [value]="''" [selected]="forma() === null">Não informada</option>
                  @for (f of opcoes().formasPagamento; track f.id) { <option [value]="f.id" [selected]="forma() === f.id">{{ f.nome }}</option> }
                </select>
              </div>
            </div>
          } @else {
            <div class="field">
              <label class="field__label" for="cc-motivo">Motivo <span class="field__req" aria-hidden="true">*</span></label>
              <textarea id="cc-motivo" class="field__input area" rows="3" maxlength="500" [value]="motivo()" (input)="motivo.set(valor($event))"></textarea>
            </div>
            @if (m.grupo) {
              <label class="check">
                <input type="checkbox" [checked]="grupo()" (change)="grupo.set(!grupo())" />
                Cancelar também as parcelas seguintes em aberto
              </label>
            }
          }
          @if (aviso()) { <app-alert tone="danger">{{ aviso() }}</app-alert> }
        </div>
      }
      <div dialog-actions>
        <button type="button" class="btn btn--secondary btn--sm" (click)="fechar()" [disabled]="enviando()">Voltar</button>
        <button type="button" class="btn btn--sm" [class.btn--primary]="acao() === 'baixa'" [class.btn--danger]="acao() === 'cancelar'" (click)="confirmar()" [disabled]="enviando()">
          @if (enviando()) { <span class="spinner" aria-hidden="true"></span> Salvando… } @else { {{ acao() === 'baixa' ? 'Confirmar baixa' : 'Cancelar lançamento' }} }
        </button>
      </div>
    </app-dialog>
  `,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); font-size: var(--text-sm); }
    .resumo { margin: 0; padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-gray-50); line-height: 1.5; }
    .grade { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); }
    .num { font-variant-numeric: tabular-nums; }
    .area { height: auto; padding: var(--space-3); resize: vertical; font-family: inherit; }
    .check { display: inline-flex; align-items: center; gap: var(--space-2); }
    @media (max-width: 30rem) { .grade { grid-template-columns: minmax(0, 1fr); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BaixaDialog {
  readonly open = input(false);
  readonly acao = input<AcaoMovimento>('baixa');
  readonly movimento = input<Movimento | null>(null);
  readonly opcoes = input.required<OpcoesFinancas>();
  readonly salvo = output<readonly Movimento[]>();
  readonly closed = output<void>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly hoje = hojeIso();
  protected readonly data = signal('');
  protected readonly valorPago = signal('');
  protected readonly conta = signal<number | null>(null);
  protected readonly forma = signal<number | null>(null);
  protected readonly motivo = signal('');
  protected readonly grupo = signal(false);
  protected readonly enviando = signal(false);
  protected readonly aviso = signal<string | null>(null);

  protected readonly contas = computed(() => this.opcoes().contas.filter((c) => c.ativa));
  protected readonly titulo = computed(() => {
    const m = this.movimento();
    if (this.acao() === 'cancelar') return 'Cancelar lançamento';
    return m?.tipo === 'RECEITA' ? 'Registrar recebimento' : 'Registrar pagamento';
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const m = this.movimento();
      this.data.set(this.hoje);
      this.valorPago.set(m ? valorParaCampo(m.valor) : '');
      this.conta.set(m?.idConta ?? null);
      this.forma.set(m?.idFormaPagamento ?? null);
      this.motivo.set('');
      this.grupo.set(false);
      this.aviso.set(null);
    });
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected idDe(ev: Event): number | null {
    const v = Number((ev.target as HTMLSelectElement).value);
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  }

  protected dia(iso: string): Date {
    return new Date(`${iso.slice(0, 10)}T12:00:00`);
  }

  protected confirmar(): void {
    const m = this.movimento();
    if (!m || this.enviando()) return;
    if (this.acao() === 'baixa') {
      const v = lerValor(this.valorPago());
      if (!this.data() || this.data() > this.hoje) return this.aviso.set('Informe uma data de pagamento até hoje.');
      if (v === null || v <= 0) return this.aviso.set('Informe o valor pago.');
      if (this.conta() === null) return this.aviso.set('Escolha a conta.');
      this.enviar(
        this.http
          .post<unknown>(apiUrl(FINANCAS_API.baixa(m.id)), {
            dataPagamento: this.data(),
            valorPago: v,
            idConta: this.conta(),
            idFormaPagamento: this.forma(),
          })
          .pipe(map((b) => [toMovimento(b)])),
        'registrar a baixa',
      );
    } else {
      if (!this.motivo().trim()) return this.aviso.set('Informe o motivo do cancelamento.');
      this.enviar(
        this.http
          .post<unknown>(apiUrl(FINANCAS_API.cancelamento(m.id)), {
            motivo: this.motivo().trim(),
            escopo: this.grupo() ? 'ABERTOS_DO_GRUPO' : 'ESTE',
          })
          .pipe(map(toMovimentos)),
        'cancelar o lançamento',
      );
    }
  }

  private enviar(req: Observable<Movimento[]>, acao: string): void {
    this.enviando.set(true);
    this.aviso.set(null);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (l) => {
        this.enviando.set(false);
        this.salvo.emit(l);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.aviso.set(erroUsuarios(e, acao));
      },
    });
  }

  protected fechar(): void {
    if (!this.enviando()) this.closed.emit();
  }
}
