import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { loadFrom } from '../../../shared/data/load-state';
import { abrirAbaPdf, entregarArquivo, mensagemDeBlob } from '../../relatorios/relatorio-arquivo';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  AcaoEtapa,
  CARTEIRINHA_API,
  ROTULO_ETAPA,
  SituacaoCarteirinha,
  paramsPdf,
  toSituacaoCarteirinha,
  tomCarteirinha,
} from './carteirinha-api';

/**
 * Situação da carteirinha na ficha do associado ou dependente: liberada ou bloqueada (pela regra
 * status + restrição; o dependente segue o titular), etapa de impressão/entrega e PDF tamanho cartão.
 */
@Component({
  selector: 'app-carteirinha-card',
  imports: [RouterLink, Alert, Icon],
  template: `
    <section class="carteirinha" aria-labelledby="t-carteirinha">
      <header class="cab">
        <span class="cab__icone" aria-hidden="true"><app-icon name="badge-check" /></span>
        <div class="cab__texto">
          <h2 id="t-carteirinha">Carteirinha</h2>
          @if (s(); as c) {
            <p>
              <span class="status" [attr.data-tone]="tom(c)"><span class="status__dot"></span>{{ c.liberada ? 'Liberada' : 'Bloqueada' }}</span>
              @if (c.liberada) {
                · {{ rotuloEtapa[c.etapa] }}
              } @else {
                · {{ c.motivo }}
              }
            </p>
          } @else if (carregando()) {
            <p class="muted">Consultando…</p>
          }
        </div>
        @if (s(); as c) {
          <div class="cab__acoes">
            @if (c.liberada) {
              <button type="button" class="btn btn--primary btn--sm" (click)="gerar(false)" [disabled]="gerando()">
                @if (gerando() === 'so') { <span class="spinner" aria-hidden="true"></span> } @else { <app-icon name="printer" /> }
                Gerar PDF
              </button>
              @if (liberadosDependentes() > 0) {
                <button type="button" class="btn btn--secondary btn--sm" (click)="gerar(true)" [disabled]="gerando()">
                  @if (gerando() === 'todos') { <span class="spinner" aria-hidden="true"></span> } @else { <app-icon name="users" /> }
                  Com {{ liberadosDependentes() }} dependente(s)
                </button>
              }
            }
          </div>
        }
      </header>

      @if (s(); as c) {
        <figure class="previa" [class.previa--bloqueada]="!c.liberada" aria-label="Prévia da frente da carteira">
          <div class="previa__cartao">
            <div class="previa__dados">
              <span class="previa__tipo">{{ titulo }}</span>
              <dl>
                <div><dt>Nome</dt><dd>{{ c.nome }}</dd></div>
                <div><dt>CPF</dt><dd>{{ cpfFormatado() }}</dd></div>
                <div><dt>Tipo</dt><dd>{{ c.tipo === 'DEPENDENTE' ? 'DEPENDENTE' : (tipoNome() || 'ASSOCIADO') }}</dd></div>
              </dl>
              <span class="previa__registro"><small>Nº de registro</small>{{ c.idPessoa }}</span>
            </div>
            <div class="previa__qr">
              @if (qrcode()) { <img [src]="qrcode()" alt="QR code validador" /> } @else { <span>QR code será criado ao gerar</span> }
              <small>Escaneie para validar</small>
            </div>
            @if (!c.liberada) { <span class="previa__tarja">BLOQUEADA</span> }
          </div>
          <figcaption>Prévia dos dados impressos. O PDF usa o modelo oficial da carteira (frente e verso).</figcaption>
        </figure>
      }

      @if (erroCarga()) {
        <app-alert tone="danger">{{ erroCarga() }} <button type="button" class="link-button" (click)="recarregar()">Tentar de novo</button></app-alert>
      }

      @if (s(); as c) {
        <dl class="dados">
          <div><dt>Situação {{ c.tipo === 'DEPENDENTE' ? 'do dependente' : '' }}</dt><dd>{{ c.situacao }}</dd></div>
          @if (c.tipo === 'DEPENDENTE') {
            <div>
              <dt>Titular</dt>
              <dd>
                @if (c.idTitular) { <a [routerLink]="['/pessoas', c.idTitular]">{{ c.titular }}</a> } @else { — }
                @if (c.situacaoTitular) { <small>({{ c.situacaoTitular }})</small> }
              </dd>
            </div>
          }
          <div><dt>Impressa</dt><dd>{{ c.impressa ? 'Sim' : 'Não' }}</dd></div>
          <div><dt>Entregue</dt><dd>{{ c.entregue ? 'Sim' : 'Não' }}</dd></div>
        </dl>

        @if (c.pendencias.length > 0 && c.liberada) {
          <ul class="pendencias" aria-label="Pendências do cadastro">
            @for (p of c.pendencias; track p) { <li><app-icon name="alert-circle" /> {{ p }}</li> }
          </ul>
        }

        @if (c.liberada) {
          <div class="etapas" role="group" aria-label="Etapa da carteirinha">
            @if (!c.impressa) {
              <button type="button" class="btn btn--secondary btn--sm" (click)="marcar('IMPRESSA')" [disabled]="marcando()">Marcar como impressa</button>
            }
            @if (!c.entregue) {
              <button type="button" class="btn btn--secondary btn--sm" (click)="marcar('ENTREGUE')" [disabled]="marcando()">
                Marcar como entregue{{ c.impressa ? '' : ' (e impressa)' }}
              </button>
            }
            @if (c.impressa) {
              <button type="button" class="link-button" (click)="marcar('REIMPRIMIR')" [disabled]="marcando()">Nova via (voltar para "a imprimir")</button>
            }
          </div>
        }

        @if (c.dependentes.length > 0) {
          <details class="deps">
            <summary>Carteirinhas dos dependentes ({{ c.dependentes.length }})</summary>
            <ul>
              @for (d of c.dependentes; track d.idPessoa) {
                <li>
                  <a [routerLink]="['/pessoas', d.idPessoa]">{{ d.nome }}</a>
                  @if (d.parentesco) { <small>{{ d.parentesco }}</small> }
                  <span class="status" [attr.data-tone]="!d.liberada ? 'danger' : d.entregue ? 'success' : d.impressa ? 'info' : 'warning'">
                    <span class="status__dot"></span>{{ !d.liberada ? 'Bloqueada' : d.entregue ? 'Entregue' : d.impressa ? 'A entregar' : 'A imprimir' }}
                  </span>
                </li>
              }
            </ul>
          </details>
        }
      }

      @if (aviso(); as a) { <app-alert [tone]="a.tom">{{ a.texto }}</app-alert> }
    </section>
  `,
  styles: `
    .carteirinha { display: flex; flex-direction: column; gap: var(--space-4); }
    .previa { margin: 0; display: flex; flex-direction: column; gap: var(--space-2); }
    .previa figcaption { font-size: var(--text-xs); color: var(--color-text-muted); }
    .previa__cartao {
      position: relative; display: grid; grid-template-columns: 1fr auto; gap: var(--space-4); align-items: center;
      width: 100%; max-width: 30rem; aspect-ratio: 85.6 / 54; padding: 1rem 1.25rem; box-sizing: border-box; overflow: hidden;
      border-radius: 0.9rem; color: #fff; background: linear-gradient(135deg, #0b0b0b 0%, #1c1c1c 58%, #f1ede6 58.2%, #f6f3ee 100%);
      box-shadow: inset 0 -0.6rem 0 #b8892e, 0 8px 20px rgba(0, 0, 0, 0.18);
    }
    .previa__dados { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
    .previa__tipo { font-size: 0.95rem; font-weight: 800; letter-spacing: 0.04em; color: #d6a84a; }
    .previa__dados dl { margin: 0; display: flex; flex-direction: column; gap: 0.25rem; }
    .previa__dados dt { font-size: 0.6rem; font-weight: 700; text-transform: uppercase; color: #d6a84a; }
    .previa__dados dd { margin: 0; font-size: 0.72rem; font-weight: 700; border-bottom: 1px solid rgba(214, 168, 74, 0.45); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .previa__registro { align-self: flex-start; display: flex; flex-direction: column; padding: 0.2rem 0.5rem; border: 1px solid #d6a84a; border-radius: 0.35rem; font-size: 0.75rem; font-weight: 700; small { font-size: 0.55rem; color: #d6a84a; } }
    .previa__qr { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; color: #222; text-align: center;
      img, span { width: 5.5rem; height: 5.5rem; padding: 0.3rem; border: 2px solid #111; border-radius: 0.4rem; background: #fff; box-sizing: border-box; }
      span { display: flex; align-items: center; font-size: 0.6rem; color: #666; }
      small { font-size: 0.55rem; font-weight: 700; text-transform: uppercase; } }
    .previa__tarja { position: absolute; inset: 42% -10% auto; transform: rotate(-12deg); padding: 0.3rem 0; text-align: center; font-weight: 800; letter-spacing: 0.3em; background: rgba(185, 28, 28, 0.88); color: #fff; }
    .previa--bloqueada .previa__cartao { filter: grayscale(0.6); }
    .cab { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) var(--space-4); }
    .cab__icone { display: inline-flex; align-items: center; justify-content: center; width: 2.5rem; height: 2.5rem; border-radius: var(--radius-md); background: var(--color-primary-soft); color: var(--color-primary); }
    .cab__texto { flex: 1; min-width: 12rem; }
    .cab__texto h2 { margin: 0; font-size: var(--text-base, 1rem); font-weight: 700; color: var(--color-navy-900); }
    .cab__texto p { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--color-gray-600); }
    .muted { color: var(--color-text-muted); }
    .cab__acoes { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .dados { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: var(--space-2) var(--space-4); margin: 0; font-size: var(--text-sm); }
    .dados dt { font-size: var(--text-xs); color: var(--color-text-muted); }
    .dados dd { margin: 0; font-weight: 600; small { font-weight: 400; color: var(--color-text-muted); } }
    .pendencias { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); font-size: var(--text-sm); color: var(--color-warning-text, #8a5a00); }
    .pendencias li { display: inline-flex; align-items: center; gap: var(--space-1); }
    .etapas { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
    .deps { font-size: var(--text-sm); }
    .deps summary { cursor: pointer; color: var(--color-primary); font-weight: 600; }
    .deps ul { list-style: none; margin: var(--space-2) 0 0; padding: 0; }
    .deps li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); padding: var(--space-2) 0; border-bottom: 1px solid var(--color-gray-100); }
    .deps li small { color: var(--color-text-muted); }
    .deps li .status { margin-left: auto; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarteirinhaCard {
  /** Id da Pessoa (associado ou dependente). */
  readonly idPessoa = input.required<number>();
  /** Da ficha: só para a prévia (o PDF usa os dados do servidor). */
  readonly cpf = input<string | null>(null);
  readonly qrcode = input<string | null | undefined>(null);
  /** Nome do tipo no banco (ex.: AFILIADO), como sai na carteira. */
  readonly tipoNome = input<string>('');

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly rotuloEtapa = ROTULO_ETAPA;
  protected readonly titulo = TERMOS.membro.toUpperCase();
  protected readonly tom = tomCarteirinha;

  private readonly tentar = signal(0);
  private readonly estado = loadFrom(
    this.idPessoa,
    (id) => this.http.get<unknown>(apiUrl(CARTEIRINHA_API.situacao(id))).pipe(map(toSituacaoCarteirinha)),
    this.tentar,
  );
  /** Situação atual (atualizada direto pela resposta das ações). */
  protected readonly s = linkedSignal<SituacaoCarteirinha | null>(() => {
    const e = this.estado();
    return e.status === 'ready' ? e.data : null;
  });
  protected readonly carregando = computed(() => this.estado().status === 'loading');
  protected readonly erroCarga = computed(() => (this.estado().status === 'error' ? 'Não foi possível consultar a carteirinha.' : null));
  protected readonly cpfFormatado = computed(() => {
    const d = (this.cpf() ?? '').replace(/\D/g, '');
    return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : '—';
  });
  protected readonly liberadosDependentes = computed(() => (this.s()?.dependentes ?? []).filter((d) => d.liberada).length);

  protected readonly gerando = signal<'so' | 'todos' | null>(null);
  protected readonly marcando = signal(false);
  protected readonly aviso = signal<{ tom: 'success' | 'danger'; texto: string } | null>(null);

  protected gerar(comDependentes: boolean): void {
    if (this.gerando()) return;
    const janela = abrirAbaPdf();
    this.gerando.set(comDependentes ? 'todos' : 'so');
    this.aviso.set(null);
    this.http
      .get(apiUrl(CARTEIRINHA_API.pdf(this.idPessoa())), { params: paramsPdf(comDependentes), responseType: 'blob', observe: 'response' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.gerando.set(null);
          const id = entregarArquivo(res, 'pdf', janela, 'carteirinha');
          this.aviso.set({ tom: 'success', texto: `Carteirinha gerada (ID ${id}). Depois de imprimir, marque como impressa.` });
        },
        error: async (e: unknown) => {
          this.gerando.set(null);
          janela?.close();
          this.aviso.set({ tom: 'danger', texto: await mensagemDeBlob(e, 'gerar a carteirinha') });
        },
      });
  }

  protected marcar(etapa: AcaoEtapa): void {
    if (this.marcando()) return;
    this.marcando.set(true);
    this.aviso.set(null);
    this.http
      .post<unknown>(apiUrl(CARTEIRINHA_API.etapa(this.idPessoa())), { etapa })
      .pipe(map(toSituacaoCarteirinha), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.marcando.set(false);
          this.s.set(s);
          this.aviso.set({
            tom: 'success',
            texto: etapa === 'IMPRESSA' ? 'Marcada como impressa.' : etapa === 'ENTREGUE' ? 'Marcada como entregue.' : 'Nova via: volta para "a imprimir".',
          });
        },
        error: (e: unknown) => {
          this.marcando.set(false);
          this.aviso.set({ tom: 'danger', texto: erroUsuarios(e, 'atualizar a carteirinha') });
        },
      });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
