import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, Subject, debounceTime, distinctUntilChanged, map, of, switchMap, catchError } from 'rxjs';

import { TERMOS } from '../../core/config/terminologia';
import { apiUrl } from '../../core/http/api-url';
import { Alert } from '../../shared/components/alert/alert';
import { Dialog } from '../../shared/components/dialog/dialog';
import { Icon } from '../../shared/components/icon/icon';
import { LoadError } from '../../shared/components/load-error/load-error';
import { Pagination } from '../../shared/components/pagination/pagination';
import { SearchField } from '../../shared/components/search-field/search-field';
import { loadFrom } from '../../shared/data/load-state';
import { erroUsuarios } from '../usuarios/data/usuarios.service';
import {
  Candidato,
  Cobranca,
  PIX_API,
  Pagina,
  Painel,
  Recorrencia,
  STATUS_COBRANCA,
  STATUS_RECORRENCIA,
  dataBr,
  paramsLista,
  seloStatus,
  somar,
  toCandidatos,
  toCobranca,
  toGeracao,
  toPaginaCobrancas,
  toPaginaRecorrencias,
  toPainel,
  toQrCode,
  toRecorrencia,
  toSincronizacao,
  urlWebhookValida,
} from './data/pix-api';

type Aba = 'recorrencias' | 'cobrancas';
type Lista = ({ aba: 'recorrencias' } & Pagina<Recorrencia>) | ({ aba: 'cobrancas' } & Pagina<Cobranca>);
type Confirmacao = { tipo: 'cancelar-rec'; alvo: Recorrencia } | { tipo: 'cancelar-cob'; alvo: Cobranca } | { tipo: 'gerar' };

/**
 * Financeiro › Pix Automático: situação da integração, autorizações dos associados (QR Code) e cobranças mensais.
 * Fica desligado até o back ter PIX_ATIVO=true e as credenciais da Caixa; a tela mostra o que falta.
 */
@Component({
  selector: 'app-pix-automatico',
  imports: [CurrencyPipe, RouterLink, Alert, Dialog, Icon, LoadError, Pagination, SearchField],
  templateUrl: './pix-automatico.html',
  styleUrl: './pix.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PixAutomaticoPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly termos = TERMOS;
  protected readonly data = dataBr;
  protected readonly statusRec = STATUS_RECORRENCIA;
  protected readonly statusCob = STATUS_COBRANCA.filter((s) => s.key !== 'CRIADA');
  protected readonly tamanhos = [20, 50, 100];

  // Painel
  private readonly tentarPainel = signal(0);
  protected readonly painel = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(PIX_API.painel)).pipe(map(toPainel)), this.tentarPainel);
  protected readonly operante = computed(() => {
    const p = this.painel();
    return p.status === 'ready' && p.data.operante;
  });

  // Listas
  protected readonly aba = signal<Aba>('recorrencias');
  protected readonly filtro = signal('');
  protected readonly status = signal('');
  protected readonly pagina = signal(0);
  protected readonly tamanho = signal(20);
  private readonly tentarLista = signal(0);
  private readonly consulta = computed(() => ({ aba: this.aba(), f: { status: this.status(), filtro: this.filtro() }, p: this.pagina(), t: this.tamanho() }));
  protected readonly lista = loadFrom(
    this.consulta,
    (c): Observable<Lista> =>
      c.aba === 'recorrencias'
        ? this.http.get<unknown>(apiUrl(PIX_API.recorrencias), { params: paramsLista(c.f, c.p, c.t) }).pipe(map((v) => ({ aba: 'recorrencias' as const, ...toPaginaRecorrencias(v) })))
        : this.http.get<unknown>(apiUrl(PIX_API.cobrancas), { params: paramsLista(c.f, c.p, c.t) }).pipe(map((v) => ({ aba: 'cobrancas' as const, ...toPaginaCobrancas(v) }))),
    this.tentarLista,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.lista();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });

  // Mensagens e ações
  protected readonly aviso = signal<string | null>(null);
  protected readonly erro = signal<string | null>(null);
  protected readonly ocupado = signal<string | null>(null);

  // Nova autorização
  protected readonly novaAberta = signal(false);
  protected readonly busca = signal('');
  protected readonly candidatos = signal<Candidato[] | null>(null);
  protected readonly buscando = signal(false);
  protected readonly escolhido = signal<Candidato | null>(null);
  protected readonly erroDialogo = signal<string | null>(null);
  private readonly busca$ = new Subject<string>();

  // QR Code
  protected readonly qr = signal<{ rec: Recorrencia; png: string | null; copiaECola: string | null } | null>(null);
  protected readonly copiado = signal(false);

  // Confirmações e webhook
  protected readonly confirmacao = signal<Confirmacao | null>(null);
  protected readonly webhookAberto = signal(false);
  protected readonly urlBase = signal('');

  constructor() {
    this.busca$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((t) => {
          if (t.trim().length < 3) {
            this.buscando.set(false);
            return of(null);
          }
          this.buscando.set(true);
          return this.http.get<unknown>(apiUrl(PIX_API.candidatos), { params: { filtro: t.trim() } }).pipe(
            map(toCandidatos),
            catchError((e: unknown) => {
              this.erroDialogo.set(erroUsuarios(e, 'buscar'));
              return of([] as Candidato[]);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((l) => {
        this.buscando.set(false);
        this.candidatos.set(l);
      });
  }

  protected selo(tipo: Aba, s: string) {
    return seloStatus(tipo === 'recorrencias' ? STATUS_RECORRENCIA : STATUS_COBRANCA, s);
  }

  protected contar(p: Painel, grupo: 'rec' | 'cob', chaves: readonly string[]): number {
    return somar(grupo === 'rec' ? p.recorrencias : p.cobrancas, chaves);
  }

  protected trocarAba(a: Aba): void {
    this.aba.set(a);
    this.status.set('');
    this.filtro.set('');
    this.pagina.set(0);
  }

  protected mudar(campo: 'filtro' | 'status', v: string): void {
    (campo === 'filtro' ? this.filtro : this.status).set(v);
    this.pagina.set(0);
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected recarregar(): void {
    this.tentarPainel.update((n) => n + 1);
    this.tentarLista.update((n) => n + 1);
  }

  // ---- nova autorização
  protected abrirNova(): void {
    this.busca.set('');
    this.candidatos.set(null);
    this.escolhido.set(null);
    this.erroDialogo.set(null);
    this.novaAberta.set(true);
  }

  protected buscar(t: string): void {
    this.busca.set(t);
    this.escolhido.set(null);
    this.erroDialogo.set(null);
    this.busca$.next(t);
  }

  protected autorizar(): void {
    const c = this.escolhido();
    if (!c || this.ocupado()) return;
    this.ocupado.set('autorizar');
    this.erroDialogo.set(null);
    this.http
      .post<unknown>(apiUrl(PIX_API.recorrencias), { idAssociado: c.idAssociado })
      .pipe(map(toRecorrencia), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.ocupado.set(null);
          this.novaAberta.set(false);
          this.recarregar();
          if (r.status === 'ERRO') this.erro.set(`O banco recusou a autorização de ${r.nome}: ${r.mensagem ?? 'sem detalhe'}.`);
          else this.verQr(r);
        },
        error: (e: unknown) => {
          this.ocupado.set(null);
          this.erroDialogo.set(erroUsuarios(e, 'criar a autorização'));
        },
      });
  }

  // ---- QR
  protected verQr(r: Recorrencia): void {
    this.copiado.set(false);
    this.qr.set({ rec: r, png: null, copiaECola: r.copiaECola });
    if (!r.copiaECola) return;
    this.http
      .get<unknown>(apiUrl(PIX_API.qrCode(r.id)))
      .pipe(map(toQrCode), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (q) => this.qr.update((v) => (v && v.rec.id === r.id ? { ...v, png: q.png, copiaECola: q.copiaECola ?? v.copiaECola } : v)),
        error: () => undefined,
      });
  }

  protected copiar(texto: string): void {
    void navigator.clipboard?.writeText(texto).then(
      () => {
        this.copiado.set(true);
        setTimeout(() => this.copiado.set(false), 2500);
      },
      () => this.copiado.set(false),
    );
  }

  // ---- ações de linha
  protected atualizar(tipo: Aba, id: number): void {
    const req: Observable<{ status: string }> = tipo === 'recorrencias'
      ? this.http.post<unknown>(apiUrl(PIX_API.atualizarRecorrencia(id)), null).pipe(map(toRecorrencia))
      : this.http.post<unknown>(apiUrl(PIX_API.atualizarCobranca(id)), null).pipe(map(toCobranca));
    this.executar(`atualizar-${tipo}-${id}`, req, (r) => `Situação consultada no banco: ${this.selo(tipo, r.status).nome.toLowerCase()}.`);
  }

  protected confirmar(): void {
    const c = this.confirmacao();
    if (!c) return;
    switch (c.tipo) {
      case 'cancelar-rec':
        this.executar('confirmar', this.http.post<unknown>(apiUrl(PIX_API.cancelarRecorrencia(c.alvo.id)), null), () => `Autorização de ${c.alvo.nome} cancelada. A forma de pagamento anterior foi restaurada.`);
        break;
      case 'cancelar-cob':
        this.executar('confirmar', this.http.post<unknown>(apiUrl(PIX_API.cancelarCobranca(c.alvo.id)), null), () => `Cobrança de ${c.alvo.nome} cancelada. Os débitos continuam em aberto para o ${this.termos.membroMin}.`);
        break;
      case 'gerar':
        this.executar('confirmar', this.http.post<unknown>(apiUrl(PIX_API.gerar), null).pipe(map(toGeracao)), (g) =>
          g.criadas === 0
            ? 'Nenhuma cobrança nova: não há débitos em aberto de quem autorizou.'
            : `${g.criadas} cobrança(s) criada(s), vencimento ${dataBr(g.vencimento)}. ${g.enviadas} já enviada(s) ao banco; as demais vão na janela de 10 a 2 dias antes do vencimento.`,
        );
        break;
    }
  }

  protected sincronizar(): void {
    this.executar('sincronizar', this.http.post<unknown>(apiUrl(PIX_API.sincronizar), null).pipe(map(toSincronizacao)), (s) =>
      `Consultadas ${s.recorrencias} autorização(ões) e ${s.cobrancas} cobrança(s); ${s.enviadas} enviada(s).` + (s.erros ? ` ${s.erros} consulta(s) falharam; tente de novo mais tarde.` : ''),
    );
  }

  protected registrarWebhook(): void {
    if (!urlWebhookValida(this.urlBase())) {
      this.erroDialogo.set('Informe o endereço público do sistema com https://, sem caminho de consulta.');
      return;
    }
    this.executar('webhook', this.http.post<unknown>(apiUrl(PIX_API.webhook), { urlBase: this.urlBase().trim() }), () => 'Webhook registrado no banco. As confirmações passam a chegar na hora.');
  }

  private executar<T>(chave: string, req: Observable<T>, ok: (r: T) => string): void {
    if (this.ocupado()) return;
    this.ocupado.set(chave);
    this.erro.set(null);
    this.aviso.set(null);
    this.erroDialogo.set(null);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.ocupado.set(null);
        this.confirmacao.set(null);
        this.webhookAberto.set(false);
        this.aviso.set(ok(r));
        this.recarregar();
      },
      error: (e: unknown) => {
        this.ocupado.set(null);
        const msg = erroUsuarios(e, 'concluir a operação');
        if (this.confirmacao() || this.webhookAberto()) this.erroDialogo.set(msg);
        else this.erro.set(msg);
      },
    });
  }

  protected tituloConfirmacao(): string {
    const c = this.confirmacao();
    return c?.tipo === 'cancelar-rec' ? 'Cancelar autorização' : c?.tipo === 'cancelar-cob' ? 'Cancelar cobrança' : 'Gerar cobranças do mês';
  }
}
