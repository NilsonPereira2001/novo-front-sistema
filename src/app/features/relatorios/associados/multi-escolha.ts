import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, signal } from '@angular/core';
import { FormControl } from '@angular/forms';

import { Icon } from '../../../shared/components/icon/icon';

export type ValorMulti = string | number;

export interface ItemMulti {
  readonly valor: ValorMulti;
  readonly nome: string;
}

let proximo = 0;

/**
 * Seleção múltipla compacta (lista de caixas de marcação num painel), ligada a um
 * FormControl de array. Sem nada marcado = "Todos".
 */
@Component({
  selector: 'app-multi-escolha',
  imports: [Icon],
  template: `
    <div class="field">
      <span class="field__label" [id]="id + '-rotulo'">{{ label() }}</span>
      <details class="multi" #det (toggle)="aberto.set(det.open)">
        <summary class="multi__botao" [attr.aria-labelledby]="id + '-rotulo ' + id + '-valor'">
          <span class="multi__valor" [id]="id + '-valor'" [class.is-vazio]="selecionados().length === 0">{{ resumo() }}</span>
          <app-icon name="chevron-down" />
        </summary>
        @if (aberto()) {
          <div class="multi__painel">
            @if (itens().length > 8) {
              <input
                type="search"
                class="field__input multi__busca"
                placeholder="Filtrar"
                [attr.aria-label]="'Filtrar ' + label()"
                [value]="busca()"
                (input)="filtrar($event)"
              />
            }
            <ul class="multi__lista" role="group" [attr.aria-label]="label()">
              @for (i of visiveis(); track i.valor) {
                <li>
                  <label class="multi__item">
                    <input type="checkbox" [checked]="marcado(i.valor)" (change)="alternar(i.valor)" />
                    <span>{{ i.nome }}</span>
                  </label>
                </li>
              } @empty {
                <li class="multi__vazio">{{ itens().length ? 'Nada encontrado.' : 'Sem opções.' }}</li>
              }
            </ul>
            @if (selecionados().length) {
              <button type="button" class="link-button multi__limpar" (click)="limpar()">Limpar seleção</button>
            }
          </div>
        }
      </details>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .multi { position: relative; }
    .multi__botao {
      display: flex; align-items: center; justify-content: space-between; gap: var(--space-2);
      min-height: 2.5rem; padding: 0 var(--space-3); border: 1px solid var(--color-gray-200); border-radius: var(--radius-md);
      background: var(--color-surface, #fff); cursor: pointer; list-style: none; font-size: var(--text-sm);
      &::-webkit-details-marker { display: none; }
      &:focus-visible { outline: none; box-shadow: var(--focus-ring); }
      app-icon { flex: none; color: var(--color-text-muted); }
    }
    .multi[open] .multi__botao { border-color: var(--color-primary); }
    .multi__valor { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .multi__valor.is-vazio { color: var(--color-text-muted); }
    .multi__painel {
      position: absolute; z-index: 20; top: calc(100% + 4px); left: 0; right: 0; min-width: 14rem;
      display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2);
      background: var(--color-surface, #fff); border: 1px solid var(--color-gray-200); border-radius: var(--radius-md); box-shadow: var(--shadow-md);
    }
    .multi__busca { min-height: 2.25rem; }
    .multi__lista { list-style: none; margin: 0; padding: 0; max-height: 15rem; overflow-y: auto; }
    .multi__item {
      display: flex; align-items: center; gap: var(--space-2); padding: var(--space-1) var(--space-2); border-radius: var(--radius-sm);
      font-size: var(--text-sm); cursor: pointer;
      &:hover { background: var(--color-gray-50); }
      input { flex: none; }
    }
    .multi__vazio { padding: var(--space-2); font-size: var(--text-sm); color: var(--color-text-muted); }
    .multi__limpar { align-self: flex-start; font-size: var(--text-xs); }
  `,
  host: { '(document:click)': 'fora($event)', '(keydown.escape)': 'fechar()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MultiEscolha {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly label = input.required<string>();
  readonly control = input.required<FormControl<readonly ValorMulti[]>>();
  readonly itens = input.required<readonly ItemMulti[]>();
  readonly todos = input('Todos');

  protected readonly id = `multi-${++proximo}`;
  protected readonly aberto = signal(false);
  protected readonly busca = signal('');
  protected readonly selecionados = signal<readonly ValorMulti[]>([]);

  constructor() {
    effect((onCleanup) => {
      const c = this.control();
      this.selecionados.set(c.value);
      const sub = c.valueChanges.subscribe((v) => this.selecionados.set(v));
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected readonly visiveis = computed(() => {
    const b = this.busca().trim().toLocaleLowerCase('pt-BR');
    return b ? this.itens().filter((i) => i.nome.toLocaleLowerCase('pt-BR').includes(b)) : this.itens();
  });

  protected readonly resumo = computed(() => {
    const sel = this.selecionados();
    if (sel.length === 0) return this.todos();
    if (sel.length === 1) return this.itens().find((i) => i.valor === sel[0])?.nome ?? '1 selecionado';
    return `${sel.length} selecionados`;
  });

  protected marcado(v: ValorMulti): boolean {
    return this.selecionados().includes(v);
  }

  protected alternar(v: ValorMulti): void {
    const atual = this.control().value;
    const novo = atual.includes(v) ? atual.filter((x) => x !== v) : [...atual, v];
    this.control().setValue(novo);
    this.control().markAsDirty();
  }

  protected limpar(): void {
    this.control().setValue([]);
    this.control().markAsDirty();
  }

  protected filtrar(ev: Event): void {
    this.busca.set((ev.target as HTMLInputElement).value);
  }

  protected fora(ev: MouseEvent): void {
    if (this.aberto() && !this.el.nativeElement.contains(ev.target as Node)) this.fechar();
  }

  protected fechar(): void {
    const det = this.el.nativeElement.querySelector('details');
    if (det?.open) det.open = false;
  }
}
