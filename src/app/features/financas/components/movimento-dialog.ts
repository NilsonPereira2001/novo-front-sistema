import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { map, of, switchMap } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { hojeIso } from '../../../shared/utils/datas';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  DadosMovimento,
  FINANCAS_API,
  Fornecedor,
  Movimento,
  OpcoesFinancas,
  ROTULO_TIPO,
  Repeticao,
  TipoMovimento,
  corpoEdicao,
  corpoFornecedor,
  corpoNovoMovimento,
  dividirParcelas,
  errosMovimento,
  lerValor,
  toFornecedor,
  toFornecedores,
  toMovimentos,
  valorParaCampo,
} from '../data/financas-api';

/**
 * Novo lançamento (despesa, receita ou transferência) ou edição de um existente.
 * Parcelado divide o valor; mensal repete. Fornecedor novo pode ser cadastrado aqui mesmo.
 */
@Component({
  selector: 'app-movimento-dialog',
  imports: [ReactiveFormsModule, CurrencyPipe, Alert, Dialog],
  template: `
    <app-dialog [titulo]="titulo()" [open]="open()" (closed)="fechar()" size="wide">
      <form id="form-movimento" class="form-grid" [formGroup]="form" (ngSubmit)="salvar()" novalidate>
        @if (!movimento()) {
          <fieldset class="span-12 tipos">
            <legend class="sr-only">Tipo do lançamento</legend>
            <div class="segmented" role="radiogroup" aria-label="Tipo do lançamento">
              @for (t of tipos; track t) {
                <button type="button" class="segmented__item" role="radio" [class.is-active]="tipo() === t" [attr.aria-checked]="tipo() === t" (click)="trocarTipo(t)">
                  {{ rotuloTipo[t] }}
                </button>
              }
            </div>
          </fieldset>
        }

        @if (tipo() === 'TRANSFERENCIA') {
          <div class="field span-6">
            <label class="field__label" for="mv-origem">Sai da conta <span class="field__req" aria-hidden="true">*</span></label>
            <select id="mv-origem" class="field__select" formControlName="idConta">
              <option [ngValue]="null">Escolha…</option>
              @for (c of contasAtivas(); track c.id) { <option [ngValue]="c.id">{{ c.nome }} ({{ c.saldoAtual | currency: 'BRL' }})</option> }
            </select>
          </div>
          <div class="field span-6">
            <label class="field__label" for="mv-destino">Entra na conta <span class="field__req" aria-hidden="true">*</span></label>
            <select id="mv-destino" class="field__select" formControlName="idContaDestino">
              <option [ngValue]="null">Escolha…</option>
              @for (c of contasAtivas(); track c.id) { <option [ngValue]="c.id">{{ c.nome }}</option> }
            </select>
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-valor">Valor (R$) <span class="field__req" aria-hidden="true">*</span></label>
            <input id="mv-valor" class="field__input num" type="text" inputmode="decimal" formControlName="valor" placeholder="0,00" autocomplete="off" />
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-data">Data <span class="field__req" aria-hidden="true">*</span></label>
            <input id="mv-data" class="field__input" type="date" [max]="hoje" formControlName="dataVencimento" />
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-doc">Documento</label>
            <input id="mv-doc" class="field__input" type="text" maxlength="60" formControlName="documento" />
          </div>
          <div class="field span-12">
            <label class="field__label" for="mv-desc">Descrição (opcional)</label>
            <input id="mv-desc" class="field__input" type="text" maxlength="200" formControlName="descricao" placeholder="Ex.: APLICAÇÃO MENSAL" />
          </div>
        } @else {
          <div class="field span-8">
            <label class="field__label" for="mv-desc">Descrição <span class="field__req" aria-hidden="true">*</span></label>
            <input id="mv-desc" class="field__input" type="text" maxlength="200" formControlName="descricao"
              [placeholder]="tipo() === 'DESPESA' ? 'Ex.: CONTA DE ENERGIA' : 'Ex.: PATROCÍNIO DO EVENTO'" />
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-valor">{{ repeticao() === 'PARCELADO' ? 'Valor total (R$)' : 'Valor (R$)' }} <span class="field__req" aria-hidden="true">*</span></label>
            <input id="mv-valor" class="field__input num" type="text" inputmode="decimal" formControlName="valor" placeholder="0,00" autocomplete="off"
              [attr.aria-describedby]="pago() ? 'mv-valor-ajuda' : null" />
            @if (pago()) { <p class="field__hint" id="mv-valor-ajuda">Já pago: para mudar o valor, estorne a baixa.</p> }
          </div>
          <div class="field span-6">
            <label class="field__label" for="mv-cat">Categoria <span class="field__req" aria-hidden="true">*</span></label>
            <select id="mv-cat" class="field__select" formControlName="idCategoria">
              <option [ngValue]="null">Escolha…</option>
              @for (c of categorias(); track c.id) {
                <option [ngValue]="c.id">{{ c.idPai ? '   ' + c.nome : c.nome }}</option>
              }
            </select>
          </div>
          <div class="field span-6">
            <label class="field__label" for="mv-forn">{{ tipo() === 'DESPESA' ? 'Fornecedor' : 'Pagador / cliente' }}</label>
            @if (novoFornecedor()) {
              <div class="inline">
                <input id="mv-forn" class="field__input" type="text" maxlength="150" formControlName="nomeFornecedor" placeholder="Nome do novo cadastro" />
                <button type="button" class="link-button" (click)="novoFornecedor.set(false)">Escolher da lista</button>
              </div>
            } @else {
              <div class="inline">
                <select id="mv-forn" class="field__select" formControlName="idFornecedor">
                  <option [ngValue]="null">Nenhum</option>
                  @for (f of fornecedores(); track f.id) { <option [ngValue]="f.id">{{ f.nome }}</option> }
                </select>
                <button type="button" class="link-button" (click)="novoFornecedor.set(true)">Cadastrar novo</button>
              </div>
            }
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-venc">Vencimento <span class="field__req" aria-hidden="true">*</span></label>
            <input id="mv-venc" class="field__input" type="date" formControlName="dataVencimento" />
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-comp">Competência</label>
            <input id="mv-comp" class="field__input" type="date" formControlName="dataCompetencia" aria-describedby="mv-comp-ajuda" />
            <p class="field__hint" id="mv-comp-ajuda">Mês a que a {{ tipo() === 'DESPESA' ? 'despesa' : 'receita' }} se refere. Vazio = vencimento.</p>
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-conta">Conta</label>
            <select id="mv-conta" class="field__select" formControlName="idConta">
              <option [ngValue]="null">A definir</option>
              @for (c of contasAtivas(); track c.id) { <option [ngValue]="c.id">{{ c.nome }}</option> }
            </select>
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-dep">Centro de custo</label>
            <select id="mv-dep" class="field__select" formControlName="idDepartamento">
              <option [ngValue]="null">Nenhum</option>
              @for (d of opcoes().departamentos; track d.id) { <option [ngValue]="d.id">{{ d.nome }}</option> }
            </select>
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-forma">Forma de pagamento</label>
            <select id="mv-forma" class="field__select" formControlName="idFormaPagamento">
              <option [ngValue]="null">Não informada</option>
              @for (f of opcoes().formasPagamento; track f.id) { <option [ngValue]="f.id">{{ f.nome }}</option> }
            </select>
          </div>
          <div class="field span-4">
            <label class="field__label" for="mv-doc">Nº do documento</label>
            <input id="mv-doc" class="field__input" type="text" maxlength="60" formControlName="documento" placeholder="NF, boleto, recibo…" />
          </div>

          @if (!movimento()) {
            <fieldset class="span-12 bloco">
              <legend class="field__label">Repetição</legend>
              <div class="radios">
                <label><input type="radio" formControlName="repeticao" value="NENHUMA" /> Única</label>
                <label><input type="radio" formControlName="repeticao" value="PARCELADO" /> Parcelada (divide o valor)</label>
                <label><input type="radio" formControlName="repeticao" value="MENSAL" /> Todo mês (repete o valor)</label>
              </div>
              @if (repeticao() !== 'NENHUMA') {
                <div class="inline inline--qtd">
                  <label class="field__label" for="mv-qtd">{{ repeticao() === 'PARCELADO' ? 'Parcelas' : 'Meses' }}</label>
                  <input id="mv-qtd" class="field__input qtd" type="number" min="2" max="120" formControlName="quantidade" />
                  @if (previa(); as p) { <span class="previa">{{ p }}</span> }
                </div>
              } @else {
                <label class="check">
                  <input type="checkbox" formControlName="pago" />
                  Já {{ tipo() === 'DESPESA' ? 'foi pago' : 'foi recebido' }}
                </label>
                @if (form.controls.pago.value) {
                  <div class="inline inline--qtd">
                    <label class="field__label" for="mv-pag">Em</label>
                    <input id="mv-pag" class="field__input data" type="date" [max]="hoje" formControlName="dataPagamento" />
                  </div>
                }
              }
            </fieldset>
          } @else if (movimento()!.grupo && movimento()!.situacao !== 'PAGO') {
            <fieldset class="span-12 bloco">
              <legend class="field__label">Aplicar a</legend>
              <div class="radios">
                <label><input type="radio" [checked]="escopo() === 'ESTE'" (change)="escopo.set('ESTE')" name="mv-escopo" /> Só esta ({{ movimento()!.parcela }}/{{ movimento()!.totalParcelas }})</label>
                <label><input type="radio" [checked]="escopo() === 'ABERTOS_DO_GRUPO'" (change)="escopo.set('ABERTOS_DO_GRUPO')" name="mv-escopo" /> Esta e as seguintes em aberto</label>
              </div>
              <p class="field__hint">Datas mudam só nesta; descrição, categoria, conta, valor e demais dados vão para as seguintes.</p>
            </fieldset>
          }

          <div class="field span-12">
            <label class="field__label" for="mv-obs">Observação</label>
            <textarea id="mv-obs" class="field__input area" rows="2" maxlength="1000" formControlName="observacao"></textarea>
          </div>
        }

        @if (tentou() && erros().length > 0) {
          <div class="span-12">
            <app-alert tone="danger" heading="Confira os campos">
              <ul class="erros">@for (e of erros(); track e) { <li>{{ e }}</li> }</ul>
            </app-alert>
          </div>
        }
        @if (erro()) {
          <div class="span-12"><app-alert tone="danger">{{ erro() }}</app-alert></div>
        }
      </form>
      <div dialog-actions>
        <button type="button" class="btn btn--secondary btn--sm" (click)="fechar()" [disabled]="enviando()">Cancelar</button>
        <button type="submit" form="form-movimento" class="btn btn--primary btn--sm" [disabled]="enviando()">
          @if (enviando()) { <span class="spinner" aria-hidden="true"></span> Salvando… } @else { {{ movimento() ? 'Salvar' : 'Lançar' }} }
        </button>
      </div>
    </app-dialog>
  `,
  styles: `
    .tipos { margin: 0; padding: 0; border: 0; min-width: 0; }
    .num { font-variant-numeric: tabular-nums; }
    .inline { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
    .inline > .field__input, .inline > .field__select { flex: 1 1 12rem; }
    .inline--qtd { margin-top: var(--space-3); }
    .qtd { width: 6rem; flex: none !important; }
    .data { width: 11rem; flex: none !important; }
    .previa { font-size: var(--text-sm); color: var(--color-text-muted); }
    .bloco { margin: 0; padding: var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-md); min-width: 0; }
    .bloco legend { padding: 0 var(--space-2); }
    .radios { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); font-size: var(--text-sm); }
    .radios label, .check { display: inline-flex; align-items: center; gap: var(--space-2); cursor: pointer; }
    .check { margin-top: var(--space-3); font-size: var(--text-sm); }
    .area { height: auto; padding: var(--space-3); resize: vertical; font-family: inherit; }
    .erros { margin: 0; padding-left: 1.1rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MovimentoDialog {
  readonly open = input(false);
  readonly opcoes = input.required<OpcoesFinancas>();
  /** Editar este lançamento; null = novo. */
  readonly movimento = input<Movimento | null>(null);
  /** Tipo inicial de um novo lançamento. */
  readonly tipoInicial = input<TipoMovimento>('DESPESA');
  readonly salvo = output<readonly Movimento[]>();
  readonly closed = output<void>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly tipos: readonly TipoMovimento[] = ['DESPESA', 'RECEITA', 'TRANSFERENCIA'];
  protected readonly rotuloTipo = ROTULO_TIPO;
  protected readonly hoje = hojeIso();
  protected readonly tipo = signal<TipoMovimento>('DESPESA');
  protected readonly escopo = signal<'ESTE' | 'ABERTOS_DO_GRUPO'>('ESTE');
  protected readonly novoFornecedor = signal(false);
  protected readonly fornecedores = signal<readonly Fornecedor[]>([]);
  protected readonly tentou = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly form = this.fb.group({
    descricao: '',
    valor: '',
    idCategoria: this.fb.control<number | null>(null),
    idFornecedor: this.fb.control<number | null>(null),
    nomeFornecedor: '',
    idConta: this.fb.control<number | null>(null),
    idContaDestino: this.fb.control<number | null>(null),
    idDepartamento: this.fb.control<number | null>(null),
    idFormaPagamento: this.fb.control<number | null>(null),
    dataVencimento: '',
    dataCompetencia: '',
    documento: '',
    observacao: '',
    repeticao: this.fb.control<Repeticao>('NENHUMA'),
    quantidade: this.fb.control<number | null>(2),
    pago: false,
    dataPagamento: '',
  });
  private readonly valores = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });
  protected readonly repeticao = computed(() => this.valores().repeticao);
  protected readonly pago = computed(() => this.movimento()?.situacao === 'PAGO');

  protected readonly titulo = computed(() => {
    const m = this.movimento();
    if (!m) return 'Novo lançamento';
    return `Editar ${ROTULO_TIPO[m.tipo].toLowerCase()}${m.parcela ? ` (${m.parcela}/${m.totalParcelas})` : ''}`;
  });
  protected readonly contasAtivas = computed(() => this.opcoes().contas.filter((c) => c.ativa || c.id === this.movimento()?.idConta));
  protected readonly categorias = computed(() => {
    const t = this.tipo();
    if (t === 'TRANSFERENCIA') return [];
    const atual = this.movimento()?.idCategoria;
    return this.opcoes().categorias.filter((c) => c.tipo === t && (c.ativa || c.id === atual));
  });

  private dados(): DadosMovimento {
    const v = this.valores();
    return { ...v, tipo: this.tipo(), idFornecedor: this.novoFornecedor() ? null : v.idFornecedor };
  }

  protected readonly erros = computed(() => errosMovimento(this.dados(), this.hoje, this.movimento() === null));

  /** "3 × R$ 33,33 + 1 de R$ 33,34" para parcelado; "12 × R$ 50,00" para mensal. */
  protected readonly previa = computed(() => {
    const v = this.valores();
    const total = lerValor(v.valor);
    const n = v.quantidade ?? 0;
    if (total === null || total <= 0 || n < 2 || n > 120) return null;
    const fmt = (x: number) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (v.repeticao === 'MENSAL') return `${n} × ${fmt(total)} = ${fmt(total * n)}`;
    const p = dividirParcelas(total, n);
    return p[0] === p[n - 1] ? `${n} × ${fmt(p[0])}` : `${n - 1} × ${fmt(p[0])} + 1 × ${fmt(p[n - 1])}`;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const m = this.movimento();
      this.tipo.set(m?.tipo ?? this.tipoInicial());
      this.escopo.set('ESTE');
      this.novoFornecedor.set(false);
      this.tentou.set(false);
      this.erro.set(null);
      this.form.reset({
        descricao: m?.descricao ?? '',
        valor: m ? valorParaCampo(m.valor) : '',
        idCategoria: m?.idCategoria ?? null,
        idFornecedor: m?.idFornecedor ?? null,
        nomeFornecedor: '',
        idConta: m?.idConta ?? null,
        idContaDestino: null,
        idDepartamento: m?.idDepartamento ?? null,
        idFormaPagamento: m?.idFormaPagamento ?? null,
        dataVencimento: m?.dataVencimento ?? (this.tipoInicial() === 'TRANSFERENCIA' ? this.hoje : ''),
        dataCompetencia: m?.dataCompetencia && m.dataCompetencia !== m.dataVencimento ? m.dataCompetencia : '',
        documento: m?.documento ?? '',
        observacao: m?.observacao ?? '',
        repeticao: 'NENHUMA',
        quantidade: 2,
        pago: false,
        dataPagamento: this.hoje,
      });
      if (this.pago()) this.form.controls.valor.disable();
      else this.form.controls.valor.enable();
      this.http
        .get<unknown>(apiUrl(FINANCAS_API.fornecedores))
        .pipe(map(toFornecedores), takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (l) => this.fornecedores.set(l), error: () => this.fornecedores.set([]) });
    });
  }

  protected trocarTipo(t: TipoMovimento): void {
    if (t === this.tipo()) return;
    this.tipo.set(t);
    this.form.patchValue({ idCategoria: null, dataVencimento: t === 'TRANSFERENCIA' ? this.hoje : this.form.controls.dataVencimento.value });
  }

  protected salvar(): void {
    this.tentou.set(true);
    if (this.erros().length > 0 || this.enviando()) return;
    const m = this.movimento();
    const d = this.dados();
    const nome = this.form.controls.nomeFornecedor.value.trim();
    this.enviando.set(true);
    this.erro.set(null);
    const fornecedor$ =
      this.novoFornecedor() && nome && d.tipo !== 'TRANSFERENCIA'
        ? this.http
            .post<unknown>(apiUrl(FINANCAS_API.fornecedores), corpoFornecedor({ nome, documento: '', telefone: '', email: '', chavePix: '', observacao: '', ativo: true }))
            .pipe(map((b) => toFornecedor(b).id))
        : of(d.idFornecedor);
    fornecedor$
      .pipe(
        switchMap((idFornecedor) => {
          const dados = { ...d, idFornecedor };
          return m
            ? this.http.put<unknown>(apiUrl(FINANCAS_API.movimento(m.id)), corpoEdicao(dados, this.escopo()))
            : this.http.post<unknown>(apiUrl(FINANCAS_API.movimentos), corpoNovoMovimento(dados));
        }),
        map(toMovimentos),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (l) => {
          this.enviando.set(false);
          this.salvo.emit(l);
        },
        error: (e: unknown) => {
          this.enviando.set(false);
          this.erro.set(erroUsuarios(e, m ? 'salvar o lançamento' : 'lançar'));
        },
      });
  }

  protected fechar(): void {
    if (!this.enviando()) this.closed.emit();
  }
}
