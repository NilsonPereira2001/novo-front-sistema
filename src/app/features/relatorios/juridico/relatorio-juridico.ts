import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { map, of } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { loadFrom } from '../../../shared/data/load-state';
import { ItemMulti, MultiEscolha, ValorMulti } from '../associados/multi-escolha';
import { formatarValor, toPrevia } from '../financeiro/relatorio-financeiro-api';
import { abrirAbaPdf, entregarArquivo, mensagemDeBlob } from '../relatorio-arquivo';
import {
  ANDAMENTOS,
  CampoJur,
  FILTRO_JUR_VAZIO,
  FiltroJur,
  RELATORIOS_JUR,
  RELATORIO_JURIDICO_API,
  SITUACOES_ATENDIMENTO,
  TipoRelatorioJur,
  definicaoJur,
  errosJur,
  filtroJurDaUrl,
  paramsJur,
  queryJur,
  toOpcoesJur,
} from './relatorio-juridico-api';

const TAMANHOS = [25, 50, 100] as const;
type Multi = 'status' | 'areas' | 'responsaveis' | 'colaboradores' | 'tipos' | 'areasAtuacao';

/**
 * Relatórios jurídicos: processos, carteira por advogado, movimentações, audiências e atendimentos.
 * Prévia paginada com totais e geração em PDF (JasperReports), Excel ou CSV com ID único no log.
 */
@Component({
  selector: 'app-relatorio-juridico',
  imports: [DecimalPipe, ReactiveFormsModule, Alert, Icon, LoadError, Pagination, MultiEscolha],
  templateUrl: './relatorio-juridico.html',
  styleUrls: ['../financeiro/relatorio-financeiro.scss', './relatorio-juridico.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelatorioJuridicoPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly grupos = (['Processos', 'Atendimentos'] as const).map((g) => ({ nome: g, itens: RELATORIOS_JUR.filter((r) => r.grupo === g) }));
  protected readonly andamentos = ANDAMENTOS;
  protected readonly situacoes = SITUACOES_ATENDIMENTO;
  protected readonly tamanhos = TAMANHOS;
  protected readonly formatar = formatarValor;

  // --- URL -------------------------------------------------------------------------------
  private readonly qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly def = computed(() => definicaoJur(this.qp().get('tipo')));
  protected readonly filtro = computed(() => filtroJurDaUrl(this.qp()));
  protected readonly pagina = computed(() => Math.max(0, (Number(this.qp().get('pagina')) || 1) - 1));
  protected readonly tamanho = computed(() => {
    const t = Number(this.qp().get('tamanho'));
    return (TAMANHOS as readonly number[]).includes(t) ? t : 25;
  });

  // --- Formulário ------------------------------------------------------------------------
  private readonly lista = () => this.fb.control<readonly ValorMulti[]>([]);
  protected readonly form = this.fb.group({
    andamento: this.fb.control(''),
    status: this.lista(),
    areas: this.lista(),
    responsaveis: this.lista(),
    de: this.fb.control(''),
    ate: this.fb.control(''),
    situacao: this.fb.control(''),
    colaboradores: this.lista(),
    tipos: this.lista(),
    areasAtuacao: this.lista(),
    texto: this.fb.control(''),
  });
  protected readonly erros = signal<string[]>([]);

  protected usa(c: CampoJur): boolean {
    return this.def()?.campos.includes(c) ?? false;
  }

  protected ctl(k: Multi): FormControl<readonly ValorMulti[]> {
    return this.form.controls[k];
  }

  // --- Opções ----------------------------------------------------------------------------
  private readonly tentarOpcoes = signal(0);
  protected readonly opcoesEstado = loadFrom(
    signal(0),
    () => this.http.get<unknown>(apiUrl(RELATORIO_JURIDICO_API.opcoes)).pipe(map(toOpcoesJur)),
    this.tentarOpcoes,
  );
  private readonly opcoes = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data : null;
  });
  private porId(l: readonly { id: number; nome: string }[] | undefined): ItemMulti[] {
    return (l ?? []).map((o) => ({ valor: o.id, nome: o.nome }));
  }
  protected readonly itens = computed<Record<Multi, ItemMulti[]>>(() => {
    const o = this.opcoes();
    return {
      status: (o?.status ?? []).map((s) => ({ valor: s, nome: s })),
      areas: (o?.areas ?? []).map((s) => ({ valor: s, nome: s })),
      responsaveis: this.porId(o?.responsaveis),
      colaboradores: this.porId(o?.colaboradores),
      tipos: this.porId(o?.tipos),
      areasAtuacao: this.porId(o?.areasAtuacao),
    };
  });

  // --- Prévia ----------------------------------------------------------------------------
  private readonly tentar = signal(0);
  private readonly consulta = computed(() => {
    const d = this.def();
    const f = this.filtro();
    if (!d || errosJur(f, d).length) return null;
    return { d, f, pagina: this.pagina(), tamanho: this.tamanho() };
  });
  protected readonly estado = loadFrom(
    this.consulta,
    (c) =>
      c === null
        ? of(null)
        : this.http
            .get<unknown>(apiUrl(RELATORIO_JURIDICO_API.previa(c.d.key)), {
              params: paramsJur(c.f, c.d, { pagina: c.pagina, tamanho: c.tamanho }),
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

  // --- Arquivos --------------------------------------------------------------------------
  protected readonly gerando = signal<'pdf' | 'xls' | 'csv' | null>(null);
  protected readonly erroArquivo = signal<string | null>(null);
  protected readonly ultimoGerado = signal<{ id: string; formato: string } | null>(null);

  constructor() {
    effect(() => {
      const f = this.filtro();
      untracked(() => this.preencher(f));
    });
  }

  private preencher(f: FiltroJur): void {
    this.form.setValue({
      andamento: f.andamento,
      status: f.status,
      areas: f.areas,
      responsaveis: f.responsaveis,
      de: f.de,
      ate: f.ate,
      situacao: f.situacao,
      colaboradores: f.colaboradores,
      tipos: f.tipos,
      areasAtuacao: f.areasAtuacao,
      texto: f.texto,
    });
    this.erros.set([]);
  }

  private filtroDoForm(): FiltroJur {
    const v = this.form.getRawValue();
    const ids = (l: readonly ValorMulti[]) => l.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    const txts = (l: readonly ValorMulti[]) => l.map(String).filter((s) => s.trim() !== '');
    return {
      ...FILTRO_JUR_VAZIO,
      andamento: v.andamento,
      status: txts(v.status),
      areas: txts(v.areas),
      responsaveis: ids(v.responsaveis),
      de: v.de,
      ate: v.ate,
      situacao: v.situacao,
      colaboradores: ids(v.colaboradores),
      tipos: ids(v.tipos),
      areasAtuacao: ids(v.areasAtuacao),
      texto: v.texto.trim(),
    };
  }

  protected escolherTipo(tipo: TipoRelatorioJur): void {
    if (this.def()?.key === tipo) return;
    this.ultimoGerado.set(null);
    this.erroArquivo.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: queryJur(tipo, this.filtroDoForm()) });
  }

  protected gerar(): void {
    const d = this.def();
    if (!d) return;
    const f = this.filtroDoForm();
    const erros = errosJur(f, d);
    this.erros.set(erros);
    if (erros.length) return;
    this.ultimoGerado.set(null);
    const q: Record<string, string | string[]> = { ...queryJur(d.key, f) };
    if (this.tamanho() !== 25) q['tamanho'] = String(this.tamanho());
    void this.router.navigate([], { relativeTo: this.route, queryParams: q });
  }

  protected limpar(): void {
    const d = this.def();
    if (d) void this.router.navigate([], { relativeTo: this.route, queryParams: { tipo: d.key } });
  }

  protected setPagina(p: number): void {
    const d = this.def();
    if (!d) return;
    const q: Record<string, string | string[]> = { ...queryJur(d.key, this.filtro()) };
    if (this.tamanho() !== 25) q['tamanho'] = String(this.tamanho());
    if (p > 0) q['pagina'] = String(p + 1);
    void this.router.navigate([], { relativeTo: this.route, queryParams: q });
  }

  protected setTamanho(t: number): void {
    const d = this.def();
    if (!d) return;
    const q: Record<string, string | string[]> = { ...queryJur(d.key, this.filtro()) };
    if (t !== 25) q['tamanho'] = String(t);
    void this.router.navigate([], { relativeTo: this.route, queryParams: q });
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
      .get(apiUrl(RELATORIO_JURIDICO_API.arquivo(d.key)), {
        params: paramsJur(this.filtro(), d, { formato }),
        responseType: 'blob',
        observe: 'response',
      })
      .subscribe({
        next: (res) => {
          this.gerando.set(null);
          const id = entregarArquivo(res, formato, janela, `juridico-${d.key}`);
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
