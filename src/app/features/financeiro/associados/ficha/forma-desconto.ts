import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../../../core/config/terminologia';
import { apiUrl } from '../../../../core/http/api-url';
import { Icon } from '../../../../shared/components/icon/icon';
import { LoadError } from '../../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../../shared/data/load-state';
import { formaDescontoUrl, seloCobrancaPix, seloOptante, seloPix, toFormaDesconto } from '../data/forma-desconto-api';

/** Ficha financeira: situação do associado no Pix Automático e no débito em conta da Caixa. */
@Component({
  selector: 'app-forma-desconto',
  imports: [CurrencyPipe, RouterLink, Icon, LoadError],
  template: `
    @let e = estado();
    <section class="card forma" aria-labelledby="fd-titulo">
      <h2 class="forma__titulo" id="fd-titulo">Forma de desconto</h2>
      @if (e.status === 'error') {
        <app-load-error [kind]="e.kind" (retry)="tentar()" />
      } @else if (e.status === 'loading') {
        <p class="sub" aria-busy="true">Carregando…</p>
      } @else {
        @let f = e.data;
        <div class="colunas">
          <!-- Débito em conta -->
          <div class="coluna" [class.is-atual]="f.debitoEmConta">
            <p class="coluna__topo"><app-icon name="building" /> Débito em conta Caixa @if (f.debitoEmConta) { <span class="tag">forma atual</span> }</p>
            @let d = f.debito;
            @if (d.contaFinal) {
              <p class="linha"><span>Conta</span><strong>Ag. {{ d.agencia || '—' }} · conta final {{ d.contaFinal }}</strong></p>
              @if (d.formato) { <p class="linha"><span>Formato no arquivo</span><strong>{{ d.formato === 'NOVO' ? 'Novo (sem operação)' : 'Antigo (com operação)' }}</strong></p> }
            }
            @if (d.problemaConta) { <p class="alerta" role="note"><app-icon name="alert-circle" /> {{ d.problemaConta }}</p> }
            @let so = optante(d.optante);
            <p class="linha"><span>Optante</span><span class="status" [attr.data-tone]="so.tom"><span class="status__dot"></span>{{ so.nome }}@if (d.optanteData) { · {{ data(d.optanteData) }} }</span></p>
            <p class="sub">{{ d.optanteDetalhe }}</p>
            @if (d.ultimoRetorno; as r) {
              <p class="linha"><span>Último retorno</span><strong>{{ r.codigo }} · {{ r.descricao }}</strong></p>
              <p class="sub">{{ data(r.data) }} · {{ r.valor | currency: 'BRL' }}</p>
            }
            @if (d.debitadosNoAno || d.recusadosNoAno) { <p class="sub">Neste ano: {{ d.debitadosNoAno }} debitado(s), {{ d.recusadosNoAno }} recusado(s).</p> }
            @if (d.historico.length > 1) {
              <details class="historico">
                <summary>Avisos de optante da Caixa ({{ d.historico.length }})</summary>
                <ul>@for (h of d.historico; track $index) { <li>{{ data(h.data) }} · {{ h.movimento === 'INCLUSAO' ? 'Inclusão' : 'Exclusão' }}@if (h.contaFinal) { · conta final {{ h.contaFinal }} }</li> }</ul>
              </details>
            }
          </div>

          <!-- Pix Automático -->
          <div class="coluna" [class.is-atual]="f.pixAutomatico">
            <p class="coluna__topo"><app-icon name="clock" /> Pix Automático @if (f.pixAutomatico) { <span class="tag">forma atual</span> }</p>
            @let p = f.pix;
            @let sp = pixSelo(p.status);
            <p class="linha"><span>Autorização</span><span class="status" [attr.data-tone]="sp.tom"><span class="status__dot"></span>{{ sp.nome }}</span></p>
            @if (p.contrato) { <p class="linha"><span>Contrato</span><strong class="cell-mono">{{ p.contrato }}</strong></p> }
            @if (p.desde) { <p class="linha"><span>Desde</span><strong>{{ data(p.desde) }}</strong></p> }
            @if (p.mensagem) { <p class="alerta" role="note"><app-icon name="alert-circle" /> {{ p.mensagem }}</p> }
            @if (p.ultimaCobranca; as c) {
              @let sc = cobSelo(c.status);
              <p class="linha"><span>Última cobrança</span><strong>{{ c.valor | currency: 'BRL' }} · vence {{ data(c.vencimento) }}</strong></p>
              <p class="sub"><span class="status" [attr.data-tone]="sc.tom"><span class="status__dot"></span>{{ sc.nome }}@if (c.pagamento) { em {{ data(c.pagamento) }} }</span>@if (c.mensagem) { · {{ c.mensagem }} }</p>
            }
            @if (!p.disponivel) { <p class="sub">O Pix Automático ainda não está ligado no sistema.</p> }
            <a class="btn btn--secondary btn--sm acao" routerLink="/financeiro/pix">{{ p.status ? 'Ver no Pix Automático' : 'Cadastrar no Pix Automático' }}</a>
          </div>
        </div>
      }
    </section>
  `,
  styles: `
    .forma { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-5); }
    .forma__titulo { margin: 0; font-size: var(--text-base, 1rem); font-weight: 700; color: var(--color-navy-900); }
    .colunas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); }
    .coluna { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-md); min-width: 0;
      &.is-atual { border-color: var(--color-primary); box-shadow: 0 0 0 1px var(--color-primary); } }
    .coluna__topo { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-1); font-weight: 700; color: var(--color-navy-900); }
    .tag { margin-left: auto; padding: 1px var(--space-2); border-radius: var(--radius-full); background: var(--color-primary-soft); color: var(--color-primary); font-size: var(--text-xs); font-weight: 700; }
    .linha { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); margin: 0; font-size: var(--text-sm);
      > span:first-child { color: var(--color-text-muted); } strong { text-align: right; overflow-wrap: anywhere; } }
    .sub { margin: 0; font-size: var(--text-xs); color: var(--color-text-muted); }
    .alerta { display: flex; gap: var(--space-2); margin: 0; font-size: var(--text-sm); color: var(--color-danger, #b42318); }
    .historico { font-size: var(--text-xs); color: var(--color-text-muted); summary { cursor: pointer; } ul { margin: var(--space-1) 0 0; padding-left: var(--space-5); } }
    .acao { align-self: flex-start; margin-top: var(--space-2); }
    @media (max-width: 48rem) { .colunas { grid-template-columns: minmax(0, 1fr); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormaDescontoCard {
  readonly idAssociado = input.required<number>();
  /** Muda quando a ficha recarrega. */
  readonly versao = input(0);

  private readonly http = inject(HttpClient);
  protected readonly termos = TERMOS;
  private readonly chave = computed(() => ({ id: this.idAssociado(), v: this.versao() }));
  private readonly tentativas = signal(0);
  protected readonly estado = loadFrom(this.chave, (c) => this.http.get<unknown>(apiUrl(formaDescontoUrl(c.id))).pipe(map(toFormaDesconto)), this.tentativas);

  protected readonly pixSelo = seloPix;
  protected readonly cobSelo = seloCobrancaPix;
  protected readonly optante = seloOptante;

  protected tentar(): void {
    this.tentativas.update((n) => n + 1);
  }

  protected data(iso: string | null): string {
    if (!iso) return '—';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
  }
}

