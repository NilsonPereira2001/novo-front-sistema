import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal } from '@angular/core';

import { ticksEixo } from '../../painel/painel-api';
import { moedaCompacta } from '../../financeiro/dashboard/dashboard-api';

/** Uma coluna do gráfico: entradas e saídas, cada uma com a parte realizada e a prevista. */
export interface ColunaFluxo {
  readonly chave: string;
  readonly rotulo: string;
  readonly entradas: number;
  readonly entradasPrevistas: number;
  readonly saidas: number;
  readonly saidasPrevistas: number;
  /** Linha extra na dica (ex.: saldo). */
  readonly extra?: string;
}

const ALTURA = 260;
const M = { top: 12, right: 8, bottom: 28, left: 64 };
const COR_ENTRADA = 'var(--viz-serie-1)';
const COR_SAIDA = 'var(--viz-serie-2)';
let proximo = 0;

/**
 * Colunas agrupadas por período: receitas × despesas (um eixo só, R$). A parte prevista fica
 * empilhada sobre a realizada, na mesma cor com hachura. Dica por período (mouse e teclado),
 * legenda e "Ver tabela".
 */
@Component({
  selector: 'app-colunas-fluxo',
  imports: [CurrencyPipe],
  template: `
    <div class="topo">
      <ul class="legenda" aria-label="Legenda">
        <li><span class="caixa" [style.background]="corEntrada"></span>Receitas</li>
        <li><span class="caixa" [style.background]="corSaida"></span>Despesas</li>
        @if (temPrevisto()) {
          <li><span class="caixa caixa--prevista"></span>Previsto (a receber / a pagar)</li>
        }
      </ul>
      <button type="button" class="link-button" (click)="tabela.set(!tabela())" [attr.aria-expanded]="tabela()">
        {{ tabela() ? 'Ver gráfico' : 'Ver tabela' }}
      </button>
    </div>

    @if (itens().length === 0) {
      <p class="vazio">Sem movimentação no período.</p>
    } @else if (tabela()) {
      <div class="table-scroll">
        <table class="data-table tabela">
          <caption class="sr-only">{{ titulo() }}</caption>
          <thead>
            <tr>
              <th scope="col">Período</th>
              <th scope="col" class="num">Receitas</th>
              @if (temPrevisto()) { <th scope="col" class="num">A receber</th> }
              <th scope="col" class="num">Despesas</th>
              @if (temPrevisto()) { <th scope="col" class="num">A pagar</th> }
            </tr>
          </thead>
          <tbody>
            @for (c of itens(); track c.chave) {
              <tr>
                <th scope="row">{{ c.rotulo }}</th>
                <td class="num">{{ c.entradas | currency: 'BRL' }}</td>
                @if (temPrevisto()) { <td class="num">{{ c.entradasPrevistas | currency: 'BRL' }}</td> }
                <td class="num">{{ c.saidas | currency: 'BRL' }}</td>
                @if (temPrevisto()) { <td class="num">{{ c.saidasPrevistas | currency: 'BRL' }}</td> }
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div class="area" [style.height.px]="altura">
        @if (g(); as g) {
          <svg [attr.width]="g.largura" [attr.height]="altura" role="img" [attr.aria-label]="titulo() + '. Use Tab para percorrer os períodos ou Ver tabela.'">
            <defs>
              @for (h of hachuras; track h.id) {
                <pattern [attr.id]="h.id" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill="var(--color-surface)" />
                  <line x1="0" y1="0" x2="0" y2="6" [attr.stroke]="h.cor" stroke-width="3" />
                </pattern>
              }
            </defs>
            @for (t of g.ticks; track t.v) {
              <line class="grade" [attr.x1]="m.left" [attr.x2]="g.largura - m.right" [attr.y1]="t.y" [attr.y2]="t.y" />
              <text class="eixo" [attr.x]="m.left - 8" [attr.y]="t.y" text-anchor="end" dominant-baseline="middle">{{ t.rotulo }}</text>
            }
            @for (c of g.colunas; track c.chave; let i = $index) {
              <g
                class="coluna"
                [class.is-foco]="foco() === i"
                tabindex="0"
                [attr.aria-label]="c.descricao"
                (pointerenter)="foco.set(i)"
                (pointerleave)="foco.set(null)"
                (focus)="foco.set(i)"
                (blur)="foco.set(null)"
              >
                <rect class="alvo" [attr.x]="c.xBanda" [attr.y]="m.top" [attr.width]="g.banda" [attr.height]="altura - m.top - m.bottom" />
                @for (b of c.barras; track b.k) {
                  <path [attr.d]="b.d" [style.fill]="b.prevista ? 'url(#' + b.hachura + ')' : b.cor" />
                }
                @if (c.rotulo) {
                  <text class="eixo" [attr.x]="c.x" [attr.y]="altura - m.bottom + 16" text-anchor="middle">{{ c.rotulo }}</text>
                }
              </g>
            }
          </svg>
          @if (foco() !== null) {
            @let c = g.colunas[foco()!];
            @let d = itens()[foco()!];
            <div class="dica" [style.left.px]="c.x" [class.dica--esquerda]="c.x > g.largura / 2" role="status">
              <p class="dica__titulo">{{ d.rotulo }}</p>
              <p class="dica__linha"><span class="caixa" [style.background]="corEntrada"></span><strong>{{ d.entradas | currency: 'BRL' }}</strong> receitas</p>
              @if (d.entradasPrevistas) {
                <p class="dica__linha dica__linha--sub">+ {{ d.entradasPrevistas | currency: 'BRL' }} a receber</p>
              }
              <p class="dica__linha"><span class="caixa" [style.background]="corSaida"></span><strong>{{ d.saidas | currency: 'BRL' }}</strong> despesas</p>
              @if (d.saidasPrevistas) {
                <p class="dica__linha dica__linha--sub">+ {{ d.saidasPrevistas | currency: 'BRL' }} a pagar</p>
              }
              @if (d.extra) { <p class="dica__total">{{ d.extra }}</p> }
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .topo { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-2); flex-wrap: wrap; }
    .legenda { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin: 0; padding: 0; list-style: none; font-size: var(--text-sm); color: var(--color-gray-600); }
    .legenda li { display: inline-flex; align-items: center; gap: var(--space-2); }
    .caixa { display: inline-block; width: 10px; height: 10px; border-radius: 2px; flex: none; }
    .caixa--prevista { background: repeating-linear-gradient(45deg, var(--color-gray-500) 0 2px, transparent 2px 4px); border: 1px solid var(--color-gray-400); }
    .area { position: relative; width: 100%; }
    svg { display: block; overflow: visible; }
    .grade { stroke: var(--color-gray-100); stroke-width: 1; shape-rendering: crispEdges; }
    .eixo { font-size: 11px; fill: var(--color-text-muted); font-variant-numeric: tabular-nums; }
    .coluna { outline: none; }
    .coluna .alvo { fill: transparent; }
    .coluna.is-foco .alvo { fill: var(--color-gray-50); }
    .coluna:focus-visible .alvo { stroke: var(--color-primary); stroke-width: 2; }
    .dica {
      position: absolute; top: 0; transform: translateX(16px); min-width: 12rem;
      padding: var(--space-2) var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-md);
      background: var(--color-surface); box-shadow: var(--shadow-md); font-size: var(--text-sm); pointer-events: none; z-index: 2;
    }
    .dica--esquerda { transform: translateX(calc(-100% - 16px)); }
    .dica p { margin: 0; }
    .dica__titulo { margin-bottom: var(--space-1) !important; font-size: var(--text-xs); color: var(--color-text-muted); }
    .dica__linha { display: flex; align-items: center; gap: var(--space-2); color: var(--color-gray-600); }
    .dica__linha--sub { padding-left: calc(10px + var(--space-2)); font-size: var(--text-xs); }
    .dica__linha strong { color: var(--color-text); font-variant-numeric: tabular-nums; }
    .dica__total { margin-top: var(--space-1) !important; padding-top: var(--space-1); border-top: 1px solid var(--color-gray-100); color: var(--color-text); font-weight: 600; }
    .vazio { margin: 0; padding: var(--space-6) 0; text-align: center; font-size: var(--text-sm); color: var(--color-text-muted); }
    .tabela .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .tabela th[scope='row'] { text-align: left; font-weight: 600; text-transform: none; letter-spacing: normal; font-size: var(--text-sm); background: transparent; color: var(--color-text); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColunasFluxo {
  readonly itens = input.required<readonly ColunaFluxo[]>();
  readonly titulo = input('Receitas e despesas por período');

  protected readonly altura = ALTURA;
  protected readonly m = M;
  protected readonly corEntrada = COR_ENTRADA;
  protected readonly corSaida = COR_SAIDA;
  private readonly uid = ++proximo;
  protected readonly hachuras = [
    { id: `hachura-e-${this.uid}`, cor: COR_ENTRADA },
    { id: `hachura-s-${this.uid}`, cor: COR_SAIDA },
  ];
  protected readonly tabela = signal(false);
  protected readonly foco = signal<number | null>(null);
  private readonly largura = signal(0);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly temPrevisto = computed(() => this.itens().some((c) => c.entradasPrevistas > 0 || c.saidasPrevistas > 0));

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const obs = new ResizeObserver(([e]) => this.largura.set(Math.floor(e.contentRect.width)));
      obs.observe(this.el.nativeElement);
      destroyRef.onDestroy(() => obs.disconnect());
    });
  }

  protected readonly g = computed(() => {
    const largura = this.largura();
    const dados = this.itens();
    if (largura < 200 || dados.length === 0) return null;
    const plotW = largura - M.left - M.right;
    const plotH = ALTURA - M.top - M.bottom;
    const max = Math.max(...dados.map((d) => Math.max(d.entradas + d.entradasPrevistas, d.saidas + d.saidasPrevistas)));
    const ticks = ticksEixo(max);
    const topo = ticks[ticks.length - 1] || 1;
    const y = (v: number) => M.top + plotH - (v / topo) * plotH;
    const banda = plotW / dados.length;
    const lb = Math.min(18, Math.max(3, (banda * 0.7 - 2) / 2));
    const passoRotulo = Math.max(1, Math.ceil(dados.length / Math.max(1, Math.floor(plotW / 48))));
    const colunas = dados.map((d, i) => {
      const x = M.left + banda * i + banda / 2;
      const barras = [
        ...pilha(`${i}e`, x - lb - 1, lb, d.entradas, d.entradasPrevistas, COR_ENTRADA, this.hachuras[0].id, y),
        ...pilha(`${i}s`, x + 1, lb, d.saidas, d.saidasPrevistas, COR_SAIDA, this.hachuras[1].id, y),
      ];
      return {
        chave: d.chave,
        x,
        xBanda: M.left + banda * i,
        barras,
        rotulo: (dados.length - 1 - i) % passoRotulo === 0 ? d.rotulo : '',
        descricao:
          `${d.rotulo}: receitas ${moedaBr(d.entradas)}` +
          (d.entradasPrevistas ? ` mais ${moedaBr(d.entradasPrevistas)} a receber` : '') +
          `; despesas ${moedaBr(d.saidas)}` +
          (d.saidasPrevistas ? ` mais ${moedaBr(d.saidasPrevistas)} a pagar` : '') +
          (d.extra ? `. ${d.extra}` : ''),
      };
    });
    return { largura, banda, colunas, ticks: ticks.map((v) => ({ v, y: y(v), rotulo: moedaCompacta(v) })) };
  });
}

/** Realizado embaixo; previsto em cima com 2px de fundo entre os dois; ponta arredondada só no topo. */
function pilha(k: string, x0: number, w: number, real: number, prev: number, cor: string, hachura: string, y: (v: number) => number) {
  const out: { k: string; d: string; cor: string; prevista: boolean; hachura: string }[] = [];
  const partes = [
    { v: real, prevista: false },
    { v: prev, prevista: true },
  ].filter((p) => p.v > 0);
  let base = 0;
  partes.forEach((p, idx) => {
    const yFundo = y(base) - (idx > 0 ? 1 : 0);
    base += p.v;
    const yTopo = y(base) + (idx < partes.length - 1 ? 1 : 0);
    const h = Math.max(0, yFundo - yTopo);
    const r = idx === partes.length - 1 ? Math.min(4, h, w / 2) : 0;
    const d =
      r > 0
        ? `M${x0},${yFundo} V${yTopo + r} Q${x0},${yTopo} ${x0 + r},${yTopo} H${x0 + w - r} Q${x0 + w},${yTopo} ${x0 + w},${yTopo + r} V${yFundo} Z`
        : `M${x0},${yFundo} V${yTopo} H${x0 + w} V${yFundo} Z`;
    out.push({ k: `${k}${idx}`, d, cor, prevista: p.prevista, hachura });
  });
  return out;
}

function moedaBr(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
