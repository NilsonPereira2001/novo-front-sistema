import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, map, of, switchMap, catchError } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { loadFrom } from '../../../shared/data/load-state';
import { ItemMulti, MultiEscolha, ValorMulti } from '../associados/multi-escolha';
import { abrirAbaPdf, entregarArquivo, mensagemDeBlob } from '../relatorio-arquivo';
import {
  AssociadoBusca,
  CampoFiltro,
  FILTRO_FIN_VAZIO,
  FiltroFin,
  RELATORIOS,
  RELATORIO_FINANCEIRO_API,
  SITUACOES_DEBITO,
  TipoRelatorio,
  definicao,
  errosFin,
  filtroFinDaUrl,
  formatarValor,
  paramsFin,
  queryFin,
  rotuloLancamento,
  toAssociados,
  toOpcoesFin,
  toPrevia,
} from './relatorio-financeiro-api';

const TAMANHOS = [25, 50, 100] as const;

/**
 * Relatórios financeiros: escolha do tipo, filtros do tipo, prévia paginada com totais e
 * geração em PDF (JasperReports), Excel ou CSV com ID único registrado no log. Estado na URL.
 */
@Component({
  selector: 'app-relatorio-financeiro',
  imports: [DecimalPipe, ReactiveFormsModule, Alert, Icon, LoadError, Pagination, MultiEscolha],
  templateUrl: './relatorio-financeiro.html',
  styleUrl: './relatorio-financeiro.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelatorioFinanceiroPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly relatorios = RELATORIOS;
  protected readonly situacoes = SITUACOES_DEBITO;
  protected readonly tamanhos = TAMANHOS;
  protected readonly formatar = formatarValor;
  protected readonly rotuloLancamento = rotuloLancamento;
  protected readonly anoAtual = new Date().getFullYear();
  protected readonly anos = Array.from({ length: 8 }, (_, i) => this.anoAtual - i);

  // --- URL -------------------------------------------------------------------------------
  private readonly qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly def = computed(() => definicao(this.qp().get('tipo')));
  protected readonly filtro = computed(() => filtroFinDaUrl(this.qp()));
  protected readonly pagina = computed(() => Math.max(0, (Number(this.qp().get('pagina')) || 1) - 1));
  protected readonly tamanho = computed(() => {
    const t = Number(this.qp().get('tamanho'));
    return (TAMANHOS as readonly number[]).includes(t) ? t : 25;
  });

  // --- Formulário ------------------------------------------------------------------------
  protected readonly form = this.fb.group({
    lancamento: this.fb.control<number | null>(null),
    ano: this.fb.control<number | null>(null),
    situacao: this.fb.control(''),
    convenios: this.fb.control<readonly ValorMulti[]>([]),
    formasPagamento: this.fb.control<readonly ValorMulti[]>([]),
    de: this.fb.control(''),
    ate: this.fb.control(''),
    situacaoAssociado: this.fb.control<'' | 'ATIVO' | 'RESTRICAO'>(''),
    adesao: this.fb.control<'' | 'ATIVO' | 'DESLIGADO'>(''),
    minimoDebitos: this.fb.control(''),
    texto: this.fb.control(''),
  });
  protected readonly associadoEscolhido = signal<AssociadoBusca | null>(null);
  protected readonly erros = signal<string[]>([]);

  protected usa(c: CampoFiltro): boolean {
    return this.def()?.campos.includes(c) ?? false;
  }

  protected obrigatorio(c: CampoFiltro): boolean {
    return this.def()?.obrigatorios.includes(c) ?? false;
  }

  protected ctl(k: 'convenios' | 'formasPagamento'): FormControl<readonly ValorMulti[]> {
    return this.form.controls[k];
  }

  // --- Opções ----------------------------------------------------------------------------
  private readonly tentarOpcoes = signal(0);
  protected readonly opcoesEstado = loadFrom(
    signal(0),
    () => this.http.get<unknown>(apiUrl(RELATORIO_FINANCEIRO_API.opcoes)).pipe(map(toOpcoesFin)),
    this.tentarOpcoes,
  );
  protected readonly opcoes = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data : null;
  });
  protected readonly itensConvenio = computed<ItemMulti[]>(() => (this.opcoes()?.convenios ?? []).map((o) => ({ valor: o.id, nome: o.nome })));
  protected readonly itensForma = computed<ItemMulti[]>(() => (this.opcoes()?.formasPagamento ?? []).map((o) => ({ valor: o.id, nome: o.nome })));

  // --- Busca de associado (extrato) -----------------------------------------------------
  private readonly buscas = new Subject<string>();
  protected readonly termoAssociado = signal('');
  protected readonly resultadosAssociado = toSignal(
    this.buscas.pipe(
      debounceTime(300),
      map((t) => t.trim()),
      distinctUntilChanged(),
      switchMap((t) =>
        t.length < 2
          ? of<AssociadoBusca[]>([])
          : this.http
              .get<unknown>(apiUrl(RELATORIO_FINANCEIRO_API.associados), { params: new HttpParams().set('texto', t) })
              .pipe(map(toAssociados), catchError(() => of<AssociadoBusca[]>([]))),
      ),
    ),
    { initialValue: [] as AssociadoBusca[] },
  );

  protected buscarAssociado(ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    this.termoAssociado.set(v);
    this.buscas.next(v);
  }

  protected escolherAssociado(a: AssociadoBusca): void {
    this.associadoEscolhido.set(a);
    this.termoAssociado.set('');
    this.buscas.next('');
  }

  protected trocarAssociado(): void {
    this.associadoEscolhido.set(null);
  }

  // --- Prévia ----------------------------------------------------------------------------
  private readonly tentar = signal(0);
  private readonly consulta = computed(() => {
    const d = this.def();
    const f = this.filtro();
    if (!d || errosFin(f, d).length) return null;
    return { d, f, pagina: this.pagina(), tamanho: this.tamanho() };
  });
  protected readonly estado = loadFrom(
    this.consulta,
    (c) =>
      c === null
        ? of(null)
        : this.http
            .get<unknown>(apiUrl(RELATORIO_FINANCEIRO_API.previa(c.d.key)), {
              params: paramsFin(c.f, c.d, { pagina: c.pagina, tamanho: c.tamanho }),
            })
            .pipe(map(toPrevia)),
    this.tentar,
  );
  private ultimo: ReturnType<typeof toPrevia> | null = null;
  protected readonly previa = computed(() => {
    const e = this.estado();
    if (e.status === 'ready') this.ultimo = e.data;
    return e.status === 'ready' ? e.data : e.status === 'loading' ? this.ultimo : null;
  });
  protected readonly carregando = computed(() => this.estado().status === 'loading' && this.consulta() !== null);
  protected readonly erroConsulta = computed(() => {
    const e = this.estado();
    return e.status === 'error' ? e.kind : null;
  });
  protected readonly totalPaginas = computed(() => {
    const p = this.previa();
    return p ? Math.max(1, Math.ceil(p.total / this.tamanho())) : 1;
  });
  /** Campos obrigatórios ainda não escolhidos (o relatório só é consultado depois). */
  protected readonly pendencias = computed(() => {
    const d = this.def();
    return d ? errosFin(this.filtro(), d) : [];
  });

  // --- Arquivos --------------------------------------------------------------------------
  protected readonly gerando = signal<'pdf' | 'xls' | 'csv' | null>(null);
  protected readonly erroArquivo = signal<string | null>(null);
  protected readonly ultimoGerado = signal<{ id: string; formato: string } | null>(null);

  constructor() {
    // A URL manda: o formulário acompanha (voltar/avançar, link compartilhado).
    effect(() => {
      const f = this.filtro();
      untracked(() => this.preencher(f));
    });
  }

  private preencher(f: FiltroFin): void {
    this.form.setValue({
      lancamento: f.lancamento,
      ano: f.ano,
      situacao: f.situacao,
      convenios: f.convenios,
      formasPagamento: f.formasPagamento,
      de: f.de,
      ate: f.ate,
      situacaoAssociado: f.situacaoAssociado,
      adesao: f.adesao,
      minimoDebitos: f.minimoDebitos === null ? '' : String(f.minimoDebitos),
      texto: f.texto,
    });
    const atual = this.associadoEscolhido();
    if (f.associado === null) this.associadoEscolhido.set(null);
    else if (!atual || atual.id !== f.associado) {
      this.associadoEscolhido.set({ id: f.associado, nome: `Associado nº ${f.associado}`, matricula: null, cpf: null, situacao: null });
    }
    this.erros.set([]);
  }

  private filtroDoForm(): FiltroFin {
    const v = this.form.getRawValue();
    const ids = (l: readonly ValorMulti[]) => l.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    const min = Number(v.minimoDebitos.trim());
    return {
      ...FILTRO_FIN_VAZIO,
      lancamento: v.lancamento,
      ano: v.ano,
      situacao: v.situacao,
      convenios: ids(v.convenios),
      formasPagamento: ids(v.formasPagamento),
      associado: this.associadoEscolhido()?.id ?? null,
      de: v.de,
      ate: v.ate,
      situacaoAssociado: v.situacaoAssociado,
      adesao: v.adesao,
      minimoDebitos: v.minimoDebitos.trim() !== '' && Number.isInteger(min) && min >= 1 ? min : null,
      texto: v.texto.trim(),
    };
  }

  protected escolherTipo(tipo: TipoRelatorio): void {
    if (this.def()?.key === tipo) return;
    this.ultimoGerado.set(null);
    this.erroArquivo.set(null);
    // Mantém o que serve ao novo tipo (ex.: lançamento, convênios, período).
    void this.router.navigate([], { relativeTo: this.route, queryParams: queryFin(tipo, this.filtroDoForm()) });
  }

  protected gerar(): void {
    const d = this.def();
    if (!d) return;
    const f = this.filtroDoForm();
    const erros = errosFin(f, d);
    this.erros.set(erros);
    if (erros.length) return;
    this.ultimoGerado.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ...queryFin(d.key, f), ...this.extras(null) } });
  }

  protected limpar(): void {
    const d = this.def();
    if (!d) return;
    this.associadoEscolhido.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tipo: d.key } });
  }

  protected setPagina(p: number): void {
    const d = this.def();
    if (!d) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ...queryFin(d.key, this.filtro()), ...this.extras(p) } });
  }

  protected setTamanho(t: number): void {
    const d = this.def();
    if (!d) return;
    const q: Record<string, string | string[]> = { ...queryFin(d.key, this.filtro()) };
    if (t !== 25) q['tamanho'] = String(t);
    void this.router.navigate([], { relativeTo: this.route, queryParams: q });
  }

  private extras(pagina: number | null): Record<string, string> {
    const out: Record<string, string> = {};
    if (this.tamanho() !== 25) out['tamanho'] = String(this.tamanho());
    if (pagina !== null && pagina > 0) out['pagina'] = String(pagina + 1);
    return out;
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }

  protected recarregarOpcoes(): void {
    this.tentarOpcoes.update((n) => n + 1);
  }

  protected gerarArquivo(formato: 'pdf' | 'xls' | 'csv'): void {
    const d = this.def();
    if (!d || this.gerando()) return;
    const janela = formato === 'pdf' ? abrirAbaPdf() : null;
    this.gerando.set(formato);
    this.erroArquivo.set(null);
    this.ultimoGerado.set(null);
    this.http
      .get(apiUrl(RELATORIO_FINANCEIRO_API.arquivo(d.key)), {
        params: paramsFin(this.filtro(), d, { formato }),
        responseType: 'blob',
        observe: 'response',
      })
      .subscribe({
        next: (res) => {
          this.gerando.set(null);
          const id = entregarArquivo(res, formato, janela, `financeiro-${d.key}`);
          if (id) this.ultimoGerado.set({ id, formato: formato === 'xls' ? 'EXCEL' : formato.toUpperCase() });
        },
        error: async (e: unknown) => {
          this.gerando.set(null);
          janela?.close();
          this.erroArquivo.set(await mensagemDeBlob(e, formato === 'pdf' ? 'gerar o PDF' : 'exportar o relatório'));
        },
      });
  }
}
