import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Barras } from '../../../shared/components/charts/barras';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { ColunaFluxo, ColunasFluxo } from '../components/colunas-fluxo';
import { FINANCAS_API, Movimento, PainelFinancas, rotuloMes, rotuloTipoConta, toPainelFinancas } from '../data/financas-api';

/**
 * Painel das finanças da empresa: saldo por conta, a pagar / a receber, resultado do mês
 * (inclui as receitas dos associados), próximos vencimentos, atrasados, despesas por categoria
 * e receitas × despesas dos últimos 12 meses.
 */
@Component({
  selector: 'app-painel-financas',
  imports: [CurrencyPipe, DatePipe, RouterLink, Barras, Icon, LoadError, ColunasFluxo],
  templateUrl: './painel-financas.html',
  styleUrl: './painel-financas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PainelFinancasPage {
  private readonly http = inject(HttpClient);
  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(
    signal(0),
    () => this.http.get<unknown>(apiUrl(FINANCAS_API.painel)).pipe(map(toPainelFinancas)),
    this.tentar,
  );
  private ultimo: PainelFinancas | null = null;
  protected readonly dados = computed(() => {
    const e = this.estado();
    if (e.status === 'ready') this.ultimo = e.data;
    return e.status === 'ready' ? e.data : e.status === 'loading' ? this.ultimo : null;
  });
  protected readonly recarregando = computed(() => this.estado().status === 'loading' && this.dados() !== null);
  protected readonly erro = computed(() => {
    const e = this.estado();
    return e.status === 'error' ? e.kind : null;
  });

  protected readonly tipoConta = rotuloTipoConta;
  protected readonly mesAtual = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  protected readonly entradasMes = computed(() => {
    const d = this.dados();
    return d ? d.receitasMes + d.associadosMes : 0;
  });
  protected readonly resultadoMes = computed(() => {
    const d = this.dados();
    return d ? this.entradasMes() - d.despesasMes : 0;
  });
  protected readonly semContas = computed(() => this.dados()?.contas.length === 0);
  protected readonly categorias = computed(() => (this.dados()?.despesasPorCategoria ?? []).map((c) => ({ nome: c.nome, total: c.valor })));
  protected readonly evolucao = computed<ColunaFluxo[]>(() =>
    (this.dados()?.evolucao ?? []).map((m) => ({
      chave: `${m.ano}-${m.mes}`,
      rotulo: rotuloMes(m.ano, m.mes),
      entradas: m.entradas,
      entradasPrevistas: 0,
      saidas: m.saidas,
      saidasPrevistas: 0,
      extra: `Resultado ${moedaBr(m.entradas - m.saidas)}`,
    })),
  );

  protected dia(iso: string | null): Date | null {
    return iso ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null;
  }

  protected sinal(m: Movimento): string {
    return m.tipo === 'RECEITA' ? '+' : '−';
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}

function moedaBr(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
