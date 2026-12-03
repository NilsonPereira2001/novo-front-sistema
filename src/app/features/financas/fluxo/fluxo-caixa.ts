import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { ColunaFluxo, ColunasFluxo } from '../components/colunas-fluxo';
import { FinancasExportar } from '../components/exportar';
import { FINANCAS_API, Fluxo, filtroFluxoDaUrl, paramsFluxo, primeiroNegativo, toFluxo, toOpcoesFinancas } from '../data/financas-api';

/**
 * Fluxo de caixa: realizado (pago/recebido, inclui associados na conta que os recebe) e projetado
 * (contas em aberto pelo vencimento; associados = ciclo atual + média dos últimos 3 meses).
 */
@Component({
  selector: 'app-fluxo-caixa',
  imports: [CurrencyPipe, RouterLink, Alert, Icon, LoadError, ColunasFluxo, FinancasExportar],
  templateUrl: './fluxo-caixa.html',
  styleUrl: './fluxo-caixa.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FluxoCaixaPage {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly filtro = computed(() => filtroFluxoDaUrl(this.params()));
  protected readonly paramsExportar = computed(() => paramsFluxo(this.filtro()));
  protected readonly caminhoArquivo = FINANCAS_API.fluxoArquivo;

  private readonly opcoesEstado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FINANCAS_API.opcoes)).pipe(map(toOpcoesFinancas)));
  protected readonly contas = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data.contas : [];
  });

  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(
    this.filtro,
    (f) => this.http.get<unknown>(apiUrl(FINANCAS_API.fluxo), { params: paramsFluxo(f) }).pipe(map(toFluxo)),
    this.tentar,
  );
  private ultimo: Fluxo | null = null;
  protected readonly dados = computed(() => {
    const e = this.estado();
    if (e.status === 'ready') this.ultimo = e.data;
    return e.status === 'ready' ? e.data : e.status === 'loading' ? this.ultimo : null;
  });
  protected readonly carregando = computed(() => this.estado().status === 'loading' && this.dados() !== null);
  protected readonly erro = computed(() => {
    const e = this.estado();
    return e.status === 'error' ? e.kind : null;
  });

  /** Campos do período mostram o que o servidor usou quando a URL não diz. */
  protected readonly de = computed(() => this.filtro().de || this.corte(this.dados()?.de));
  protected readonly ate = computed(() => this.filtro().ate || this.corte(this.dados()?.ate));
  protected readonly negativo = computed(() => {
    const d = this.dados();
    return d ? primeiroNegativo(d) : null;
  });
  protected readonly colunas = computed<ColunaFluxo[]>(() =>
    (this.dados()?.periodos ?? []).map((p) => ({
      chave: p.inicio,
      rotulo: p.rotulo,
      entradas: p.entradas + p.associados + Math.max(0, p.transferencias),
      entradasPrevistas: p.entradasPrevistas + p.associadosPrevistos,
      saidas: p.saidas + Math.max(0, -p.transferencias),
      saidasPrevistas: p.saidasPrevistas + p.folhaPrevista,
      extra: `Saldo ${p.futuro ? 'projetado' : 'no fim'}: ${moedaBr(p.futuro ? p.saldoProjetado : p.saldoRealizado)}`,
    })),
  );

  private corte(iso: string | undefined): string {
    if (!iso) return '';
    return this.filtro().agrupar === 'MES' ? iso.slice(0, 7) : iso.slice(0, 10);
  }

  protected mudar(filtros: Record<string, string | number | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: filtros, queryParamsHandling: 'merge' });
  }

  protected campo(nome: 'de' | 'ate' | 'conta', ev: Event): void {
    this.mudar({ [nome]: (ev.target as HTMLInputElement | HTMLSelectElement).value || null });
  }

  /** Ao trocar o agrupamento, o período volta ao padrão (os formatos são diferentes). */
  protected agrupar(a: 'MES' | 'DIA'): void {
    if (a !== this.filtro().agrupar) this.mudar({ agrupar: a === 'MES' ? null : a, de: null, ate: null });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}

function moedaBr(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
