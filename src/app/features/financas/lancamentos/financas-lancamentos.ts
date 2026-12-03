import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { loadFrom } from '../../../shared/data/load-state';
import { injectListUrlState } from '../../../shared/data/list-url-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { AcaoMovimento, BaixaDialog } from '../components/baixa-dialog';
import { FinancasExportar } from '../components/exportar';
import { MovimentoDialog } from '../components/movimento-dialog';
import {
  Aba,
  CampoData,
  FINANCAS_API,
  FiltroMovimentos,
  FiltroSituacao,
  Movimento,
  OpcoesFinancas,
  ROTULO_TIPO,
  SITUACOES_FILTRO,
  TipoMovimento,
  filtroDaUrl,
  paramsMovimentos,
  rotuloSituacao,
  toMovimento,
  toOpcoesFinancas,
  toPaginaMovimentos,
  tomSituacao,
} from '../data/financas-api';

const VAZIO: OpcoesFinancas = { contas: [], categorias: [], departamentos: [], formasPagamento: [], bancos: [] };

/**
 * Contas a pagar e a receber da empresa: filtros na URL, resumo do filtro, baixa, estorno,
 * edição (uma parcela ou as seguintes em aberto), cancelamento com motivo e exportação.
 */
@Component({
  selector: 'app-financas-lancamentos',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Icon, LoadError, Pagination, SearchField, BaixaDialog, FinancasExportar, MovimentoDialog],
  templateUrl: './financas-lancamentos.html',
  styleUrl: './financas-lancamentos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinancasLancamentosPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly url = injectListUrlState({ defaultSize: 25, sizeOptions: [25, 50, 100] });

  protected readonly abas: readonly { key: Aba; nome: string }[] = [
    { key: 'TODOS', nome: 'Todos' },
    { key: 'DESPESA', nome: 'A pagar' },
    { key: 'RECEITA', nome: 'A receber' },
    { key: 'TRANSFERENCIA', nome: 'Transferências' },
  ];
  protected readonly situacoes = SITUACOES_FILTRO;
  protected readonly rotuloTipo = ROTULO_TIPO;
  protected readonly rotuloSituacao = rotuloSituacao;
  protected readonly tom = tomSituacao;
  protected readonly caminhoArquivo = FINANCAS_API.movimentosArquivo;

  protected readonly filtro = computed<FiltroMovimentos>(() => filtroDaUrl(this.url.params()));
  protected readonly paramsExportar = computed(() => paramsMovimentos(this.filtro()));
  protected readonly temFiltro = computed(() => {
    const f = this.filtro();
    return !!(f.situacao || f.categoria || f.conta || f.fornecedor || f.departamento || f.de || f.ate || f.texto);
  });

  // Opções (contas, categorias…)
  private readonly opcoesEstado = loadFrom(signal(0), () =>
    this.http.get<unknown>(apiUrl(FINANCAS_API.opcoes)).pipe(map(toOpcoesFinancas)),
  );
  protected readonly opcoes = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data : VAZIO;
  });
  protected readonly categoriasFiltro = computed(() => {
    const aba = this.filtro().aba;
    return this.opcoes().categorias.filter((c) => aba === 'TODOS' || c.tipo === aba);
  });

  // Lista
  private readonly tentar = signal(0);
  private readonly consulta = computed(() => ({ f: this.filtro(), page: this.url.page(), size: this.url.size() }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) =>
      this.http
        .get<unknown>(apiUrl(FINANCAS_API.movimentos), { params: paramsMovimentos(c.f, { pagina: c.page, tamanho: c.size }) })
        .pipe(map(toPaginaMovimentos)),
    this.tentar,
  );
  private ultima: ReturnType<typeof toPaginaMovimentos> | null = null;
  protected readonly pagina = computed(() => {
    const e = this.estado();
    if (e.status === 'ready') this.ultima = e.data;
    return e.status === 'ready' ? e.data : e.status === 'loading' ? this.ultima : null;
  });
  protected readonly carregando = computed(() => this.estado().status === 'loading');
  protected readonly erro = computed(() => {
    const e = this.estado();
    return e.status === 'error' ? e.kind : null;
  });
  protected readonly totalPaginas = computed(() => {
    const p = this.pagina();
    return p ? Math.max(1, Math.ceil(p.total / Math.max(1, p.tamanho))) : 1;
  });

  // Diálogos
  protected readonly formAberto = signal(false);
  protected readonly editando = signal<Movimento | null>(null);
  protected readonly tipoNovo = signal<TipoMovimento>('DESPESA');
  protected readonly acaoAberta = signal(false);
  protected readonly acao = signal<AcaoMovimento>('baixa');
  protected readonly alvo = signal<Movimento | null>(null);
  protected readonly aviso = signal<{ tom: 'success' | 'danger'; texto: string } | null>(null);
  protected readonly estornando = signal<number | null>(null);

  constructor() {
    // Atalho do painel: /financas/lancamentos?novo=DESPESA
    const novo = (this.url.params().get('novo') ?? '').toUpperCase();
    if (novo === 'DESPESA' || novo === 'RECEITA' || novo === 'TRANSFERENCIA') {
      this.novo(novo);
      this.url.setFilters({ novo: null });
    }
  }

  protected trocarAba(aba: Aba): void {
    this.url.setFilters({ tipo: aba === 'TODOS' ? null : aba, categoria: null });
  }

  protected filtrar(campo: string, ev: Event): void {
    const v = (ev.target as HTMLInputElement | HTMLSelectElement).value;
    this.url.setFilters({ [campo]: v || null });
  }

  protected trocarSituacao(ev: Event): void {
    const v = (ev.target as HTMLSelectElement).value as FiltroSituacao;
    this.url.setFilters({ situacao: v || null });
  }

  protected trocarCampoData(ev: Event): void {
    const v = (ev.target as HTMLSelectElement).value as CampoData;
    this.url.setFilters({ data: v === 'VENCIMENTO' ? null : v });
  }

  protected limpar(): void {
    this.url.clearSearch();
    this.url.setFilters({ situacao: null, categoria: null, conta: null, fornecedor: null, centro: null, data: null, de: null, ate: null });
  }

  protected novo(tipo: TipoMovimento): void {
    this.editando.set(null);
    this.tipoNovo.set(tipo);
    this.formAberto.set(true);
  }

  protected editar(m: Movimento): void {
    this.editando.set(m);
    this.formAberto.set(true);
  }

  protected abrirAcao(m: Movimento, acao: AcaoMovimento): void {
    this.alvo.set(m);
    this.acao.set(acao);
    this.acaoAberta.set(true);
  }

  protected salvou(l: readonly Movimento[], origem: 'form' | 'acao'): void {
    const novo = origem === 'form' && this.editando() === null;
    this.formAberto.set(false);
    this.acaoAberta.set(false);
    const texto =
      origem === 'acao'
        ? this.acao() === 'baixa'
          ? 'Baixa registrada.'
          : l.length > 1 ? `${l.length} lançamentos cancelados.` : 'Lançamento cancelado.'
        : novo
          ? l.length > 1 ? `${l.length} lançamentos criados.` : 'Lançamento criado.'
          : l.length > 1 ? `${l.length} lançamentos atualizados.` : 'Lançamento atualizado.';
    this.aviso.set({ tom: 'success', texto });
    this.tentar.update((n) => n + 1);
  }

  protected estornar(m: Movimento): void {
    if (this.estornando() !== null) return;
    this.estornando.set(m.id);
    this.aviso.set(null);
    this.http
      .post<unknown>(apiUrl(FINANCAS_API.estorno(m.id)), {})
      .pipe(map(toMovimento), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.estornando.set(null);
          this.aviso.set({ tom: 'success', texto: 'Baixa estornada: o lançamento voltou a ficar em aberto.' });
          this.tentar.update((n) => n + 1);
        },
        error: (e: unknown) => {
          this.estornando.set(null);
          this.aviso.set({ tom: 'danger', texto: erroUsuarios(e, 'estornar a baixa') });
        },
      });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }

  protected dia(iso: string | null): Date | null {
    return iso ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null;
  }

  /** Sinal do valor na lista: + receita, − despesa. */
  protected sinal(m: Movimento): string {
    return m.tipo === 'RECEITA' ? '+' : m.tipo === 'DESPESA' ? '−' : '';
  }
}
