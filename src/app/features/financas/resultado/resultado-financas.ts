import { CurrencyPipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { FinancasExportar } from '../components/exportar';
import { FINANCAS_API, Resultado, linhasVisiveis, toResultado } from '../data/financas-api';

type Regime = 'CAIXA' | 'COMPETENCIA';

/** Resultado (DRE gerencial): receitas − despesas por categoria e mês, no regime de caixa ou competência. */
@Component({
  selector: 'app-resultado-financas',
  imports: [CurrencyPipe, NgTemplateOutlet, RouterLink, Icon, LoadError, FinancasExportar],
  templateUrl: './resultado-financas.html',
  styleUrl: './resultado-financas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultadoFinancasPage {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  private readonly anoAtual = new Date().getFullYear();
  protected readonly anos = Array.from({ length: 6 }, (_, i) => this.anoAtual - i);
  protected readonly filtro = computed(() => {
    const p = this.params();
    const ano = Number(p.get('ano'));
    return {
      ano: Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? ano : this.anoAtual,
      regime: ((p.get('regime') ?? '').toUpperCase() === 'COMPETENCIA' ? 'COMPETENCIA' : 'CAIXA') as Regime,
    };
  });
  protected readonly paramsExportar = computed(() => new HttpParams().set('ano', this.filtro().ano).set('regime', this.filtro().regime));
  protected readonly caminhoArquivo = FINANCAS_API.resultadoArquivo;

  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(
    this.filtro,
    (f) => this.http.get<unknown>(apiUrl(FINANCAS_API.resultado), { params: new HttpParams().set('ano', f.ano).set('regime', f.regime) }).pipe(map(toResultado)),
    this.tentar,
  );
  private ultimo: Resultado | null = null;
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

  protected readonly abertas = signal<ReadonlySet<number>>(new Set());
  protected readonly receitas = computed(() => linhasVisiveis(this.dados()?.receitas ?? [], this.abertas()));
  protected readonly despesas = computed(() => linhasVisiveis(this.dados()?.despesas ?? [], this.abertas()));
  protected readonly comFilhas = computed(() => {
    const s = new Set<number>();
    const d = this.dados();
    // Principal com subcategorias = linha de nível 0 seguida de nível 1.
    for (const lista of [d?.receitas ?? [], d?.despesas ?? []]) {
      lista.forEach((l, i) => {
        if (l.nivel === 0 && l.idCategoria !== null && lista[i + 1]?.nivel === 1) s.add(l.idCategoria);
      });
    }
    return s;
  });
  protected readonly totais = computed(() => {
    const d = this.dados();
    const soma = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
    return d ? { receitas: soma(d.totalReceitas), despesas: soma(d.totalDespesas), resultado: soma(d.resultado) } : null;
  });

  protected alternar(id: number | null): void {
    if (id === null) return;
    const s = new Set(this.abertas());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.abertas.set(s);
  }

  protected mudar(q: Record<string, string | number | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: q, queryParamsHandling: 'merge' });
  }

  protected ano(ev: Event): void {
    const v = Number((ev.target as HTMLSelectElement).value);
    this.mudar({ ano: v === this.anoAtual ? null : v });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
