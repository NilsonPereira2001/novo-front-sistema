import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  ABRANGENCIAS,
  ACOMODACOES,
  COBERTURAS,
  FAIXAS_ANS,
  FaixaEditavel,
  PLANOS_API,
  Plano,
  Produto,
  ProdutoFormValor,
  corpoProduto,
  lacunasFaixas,
  problemasFaixas,
  reajustar,
  rotuloFaixa,
  toPlano,
  valorProdutoForm,
} from '../data/planos-saude-api';

/**
 * Diálogo do produto (criar/editar com a tabela de faixas etárias) e do reajuste percentual.
 * modo: 'produto' (produto null = novo) ou 'reajuste'.
 */
@Component({
  selector: 'app-produto-dialog',
  imports: [CurrencyPipe, Alert, Dialog, Icon],
  template: `
    <app-dialog [open]="aberto()" [titulo]="titulo()" size="wide" (closed)="fechar()">
      @if (modo() === 'produto') {
        <div class="form">
          <div class="form-grid">
            <div class="field span-6">
              <label class="field__label" for="pr-nome">Nome do produto <span class="field__req" aria-hidden="true">*</span></label>
              <input id="pr-nome" class="field__input" maxlength="150" [value]="v().nome" (input)="set('nome', maiusc($event))" />
            </div>
            <div class="field span-3">
              <label class="field__label" for="pr-ans">Registro ANS do produto</label>
              <input id="pr-ans" class="field__input" maxlength="30" [value]="v().registroAns" (input)="set('registroAns', maiusc($event))" />
            </div>
            <div class="field span-3">
              <label class="field__label" for="pr-acom">Acomodação</label>
              <select id="pr-acom" class="field__select" [value]="v().acomodacao" (change)="set('acomodacao', texto($event))">
                <option value="">—</option>
                @for (a of acomodacoes; track a) { <option [value]="a">{{ a }}</option> }
              </select>
            </div>
            <div class="field span-6">
              <label class="field__label" for="pr-cob">Segmentação / cobertura</label>
              <select id="pr-cob" class="field__select" [value]="v().cobertura" (change)="set('cobertura', texto($event))">
                <option value="">—</option>
                @for (c of coberturas; track c) { <option [value]="c">{{ c }}</option> }
                @if (v().cobertura && !coberturas.includes($any(v().cobertura))) { <option [value]="v().cobertura">{{ v().cobertura }}</option> }
              </select>
            </div>
            <div class="field span-3">
              <label class="field__label" for="pr-abr">Abrangência</label>
              <select id="pr-abr" class="field__select" [value]="v().abrangencia" (change)="set('abrangencia', texto($event))">
                <option value="">—</option>
                @for (a of abrangencias; track a) { <option [value]="a">{{ a }}</option> }
              </select>
            </div>
            <div class="field span-3">
              <span class="field__label">Opções</span>
              <label class="check"><input type="checkbox" [checked]="v().coparticipacao" (change)="set('coparticipacao', marcado($event))" /> Coparticipação</label>
              <label class="check"><input type="checkbox" [checked]="v().ativo" (change)="set('ativo', marcado($event))" /> Produto ativo</label>
            </div>
          </div>

          <div>
            <div class="toolbar-inline">
              <h3 class="bloco__titulo">Valores por faixa etária</h3>
              <div class="linha-acoes">
                <button type="button" class="link-button" (click)="usarAns()">Usar as 10 faixas da ANS</button>
                <button type="button" class="link-button" (click)="adicionarFaixa()"><app-icon name="plus" /> Faixa</button>
              </div>
            </div>
            <table class="editor-faixas">
              <caption class="sr-only">Faixas etárias e valores</caption>
              <thead><tr><th scope="col">De (anos)</th><th scope="col">Até (anos)</th><th scope="col">Valor mensal (R$)</th><th scope="col"><span class="sr-only">Remover</span></th></tr></thead>
              <tbody>
                @for (f of v().faixas; track $index; let i = $index) {
                  <tr>
                    <td><input class="field__input idade" type="number" min="0" max="130" [attr.aria-label]="'Idade inicial da linha ' + (i + 1)" [value]="f.idadeMinima ?? ''" (input)="faixa(i, 'idadeMinima', $event)" /></td>
                    <td><input class="field__input idade" type="number" min="0" max="130" [attr.aria-label]="'Idade final da linha ' + (i + 1)" [value]="f.idadeMaxima ?? ''" (input)="faixa(i, 'idadeMaxima', $event)" /></td>
                    <td><input class="field__input valor" type="number" min="0" step="0.01" inputmode="decimal" [attr.aria-label]="'Valor da linha ' + (i + 1)" [value]="f.valor ?? ''" (input)="faixa(i, 'valor', $event)" /></td>
                    <td><button type="button" class="icon-btn icon-btn--danger" (click)="removerFaixa(i)" [attr.aria-label]="'Remover linha ' + (i + 1)"><app-icon name="trash" /></button></td>
                  </tr>
                }
              </tbody>
            </table>
            <p class="nota">Para a última faixa use "até 130" (significa "ou mais").</p>
            @if (tentou() && problemas().length) { <ul class="problemas">@for (p of problemas(); track p) { <li>{{ p }}</li> }</ul> }
            @if (lacunas().length && !problemas().length) { <app-alert tone="warning">Idades sem faixa: {{ lacunas().join(', ') }}. Quem estiver nessas idades não terá valor.</app-alert> }
          </div>
        </div>
      } @else if (produto(); as p) {
        <div class="form">
          <p class="nota">Aplica o mesmo percentual a todas as faixas de <strong>{{ p.nome }}</strong>. Vale a partir do próximo lançamento do mês.</p>
          <div class="field">
            <label class="field__label" for="re-pct">Reajuste (%)</label>
            <input id="re-pct" class="field__input" type="number" step="0.01" inputmode="decimal" placeholder="Ex.: 12,5" [value]="percentual() ?? ''" (input)="percentual.set(numero($event))" style="max-width: 10rem" />
          </div>
          @if (percentual(); as pct) {
            <table class="faixas">
              <caption class="sr-only">Prévia do reajuste</caption>
              <thead><tr><th scope="col">Faixa</th><th scope="col">Atual</th><th scope="col">Novo</th></tr></thead>
              <tbody>
                @for (f of p.faixas; track f.idadeMinima) {
                  <tr><td>{{ rotulo(f) }}</td><td>{{ f.valor | currency: 'BRL' }}</td><td><strong>{{ novo(f.valor, pct) | currency: 'BRL' }}</strong></td></tr>
                }
              </tbody>
            </table>
          }
        </div>
      }
      @if (erro(); as m) { <app-alert tone="danger">{{ m }}</app-alert> }
      <div dialog-actions>
        <button type="button" class="btn btn--secondary btn--sm" (click)="fechar()" [disabled]="enviando()">Cancelar</button>
        <button type="button" class="btn btn--primary btn--sm" (click)="salvar()" [disabled]="enviando()">
          @if (enviando()) { <span class="spinner" aria-hidden="true"></span> }
          {{ modo() === 'reajuste' ? 'Aplicar reajuste' : produto() ? 'Salvar produto' : 'Criar produto' }}
        </button>
      </div>
    </app-dialog>
  `,
  styleUrl: '../planos.scss',
  host: { style: 'display: contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProdutoDialog {
  readonly aberto = input(false);
  readonly modo = input<'produto' | 'reajuste'>('produto');
  readonly idPlano = input.required<number>();
  /** null = novo produto. */
  readonly produto = input<Produto | null>(null);
  readonly fechado = output<void>();
  readonly salvo = output<Plano>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly acomodacoes = ACOMODACOES;
  protected readonly coberturas: readonly string[] = COBERTURAS;
  protected readonly abrangencias = ABRANGENCIAS;
  protected readonly rotulo = rotuloFaixa;
  protected readonly novo = reajustar;

  protected readonly v = signal<ProdutoFormValor>(valorProdutoForm(null));
  protected readonly percentual = signal<number | null>(null);
  protected readonly tentou = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly problemas = computed(() => {
    const v = this.v();
    return [...(v.nome.trim() ? [] : ['Informe o nome do produto.']), ...problemasFaixas(v.faixas)];
  });
  protected readonly lacunas = computed(() => lacunasFaixas(this.v().faixas));
  protected readonly titulo = computed(() => (this.modo() === 'reajuste' ? 'Reajuste de valores' : this.produto() ? 'Editar produto' : 'Novo produto'));

  constructor() {
    // Ao abrir, carrega o produto (ou as faixas da ANS para um novo).
    effect(() => {
      if (!this.aberto()) return;
      const p = this.produto();
      untracked(() => {
        this.v.set(valorProdutoForm(p));
        this.percentual.set(null);
        this.tentou.set(false);
        this.erro.set(null);
      });
    });
  }

  protected set<K extends keyof ProdutoFormValor>(k: K, valor: ProdutoFormValor[K]): void {
    this.v.update((v) => ({ ...v, [k]: valor }));
  }

  protected maiusc(ev: Event): string {
    return (ev.target as HTMLInputElement).value.toUpperCase();
  }

  protected texto(ev: Event): string {
    return (ev.target as HTMLSelectElement).value;
  }

  protected marcado(ev: Event): boolean {
    return (ev.target as HTMLInputElement).checked;
  }

  protected numero(ev: Event): number | null {
    const t = (ev.target as HTMLInputElement).value;
    if (t === '') return null;
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }

  protected faixa(i: number, campo: keyof FaixaEditavel, ev: Event): void {
    const n = this.numero(ev);
    this.v.update((v) => ({ ...v, faixas: v.faixas.map((f, j) => (j === i ? { ...f, [campo]: n } : f)) }));
  }

  protected adicionarFaixa(): void {
    this.v.update((v) => {
      const ult = v.faixas.at(-1);
      const ini = ult?.idadeMaxima !== null && ult?.idadeMaxima !== undefined ? ult.idadeMaxima + 1 : 0;
      return { ...v, faixas: [...v.faixas, { idadeMinima: ini, idadeMaxima: null, valor: null }] };
    });
  }

  protected removerFaixa(i: number): void {
    this.v.update((v) => ({ ...v, faixas: v.faixas.filter((_, j) => j !== i) }));
  }

  protected usarAns(): void {
    this.v.update((v) => {
      // Mantém os valores das faixas que já batiam com a da ANS.
      const antes = new Map(v.faixas.map((f) => [`${f.idadeMinima}-${f.idadeMaxima}`, f.valor]));
      return { ...v, faixas: FAIXAS_ANS.map((f) => ({ ...f, valor: antes.get(`${f.idadeMinima}-${f.idadeMaxima}`) ?? null })) };
    });
  }

  protected fechar(): void {
    if (!this.enviando()) this.fechado.emit();
  }

  protected salvar(): void {
    if (this.enviando()) return;
    let req;
    if (this.modo() === 'reajuste') {
      const p = this.produto();
      const pct = this.percentual();
      if (!p) return;
      if (!pct) return this.erro.set('Informe o percentual do reajuste.');
      req = this.http.post<unknown>(apiUrl(PLANOS_API.reajuste(p.id)), { percentual: pct });
    } else {
      this.tentou.set(true);
      if (this.problemas().length) return this.erro.set('Confira o produto e as faixas.');
      const corpo = corpoProduto(this.v());
      const p = this.produto();
      req = p ? this.http.put<unknown>(apiUrl(PLANOS_API.produto(p.id)), corpo) : this.http.post<unknown>(apiUrl(PLANOS_API.produtos(this.idPlano())), corpo);
    }
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(map(toPlano), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (pl) => {
        this.enviando.set(false);
        this.salvo.emit(pl);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, this.modo() === 'reajuste' ? 'aplicar o reajuste' : 'salvar o produto'));
      },
    });
  }
}
