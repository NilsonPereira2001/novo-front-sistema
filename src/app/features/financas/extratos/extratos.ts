import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { injectListUrlState } from '../../../shared/data/list-url-state';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { FINANCAS_API, OpcoesFinancas, rotuloSituacao, toOpcoesFinancas } from '../data/financas-api';
import {
  EXTRATOS_API,
  Importacao,
  LinhaExtrato,
  StatusLinha,
  Sugestao,
  corpoImportacao,
  filtroExtratoDaUrl,
  paramsExtrato,
  problemaArquivo,
  toImportacao,
  toPaginaExtrato,
} from '../data/extratos-api';

const VAZIO: OpcoesFinancas = { contas: [], categorias: [], departamentos: [], formasPagamento: [], bancos: [] };

/**
 * Importação de extratos (OFX/CSV) e conciliação: cada linha do banco é ligada a um lançamento
 * (baixando-o, se estava em aberto), vira um lançamento novo ou é ignorada.
 */
@Component({
  selector: 'app-extratos',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Dialog, Icon, LoadError, Pagination, SearchField],
  templateUrl: './extratos.html',
  styleUrl: './extratos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExtratosPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly url = injectListUrlState({ defaultSize: 50, sizeOptions: [25, 50, 100] });
  protected readonly filtro = computed(() => filtroExtratoDaUrl(this.url.params()));
  protected readonly situacoes: readonly { key: StatusLinha | ''; nome: string }[] = [
    { key: 'PENDENTE', nome: 'Pendentes' },
    { key: 'CONCILIADO', nome: 'Conciliadas' },
    { key: 'IGNORADO', nome: 'Ignoradas' },
    { key: '', nome: 'Todas' },
  ];
  protected readonly rotuloSituacao = rotuloSituacao;

  private readonly opcoesEstado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FINANCAS_API.opcoes)).pipe(map(toOpcoesFinancas)));
  protected readonly opcoes = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data : VAZIO;
  });
  protected readonly contasAtivas = computed(() => this.opcoes().contas.filter((c) => c.ativa));

  // Lista
  private readonly tentar = signal(0);
  private readonly consulta = computed(() => ({ f: this.filtro(), page: this.url.page(), size: this.url.size() }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) => this.http.get<unknown>(apiUrl(EXTRATOS_API.lista), { params: paramsExtrato(c.f, c.page, c.size) }).pipe(map(toPaginaExtrato)),
    this.tentar,
  );
  private ultima: ReturnType<typeof toPaginaExtrato> | null = null;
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
  protected readonly totalPaginas = computed(() => Math.max(1, Math.ceil((this.pagina()?.total ?? 0) / this.url.size())));

  // Importação
  protected readonly contaImport = signal<number | null>(null);
  protected readonly arquivo = signal<File | null>(null);
  protected readonly importando = signal(false);
  protected readonly resultado = signal<Importacao | null>(null);
  protected readonly erroImport = signal<string | null>(null);

  // Ações
  protected readonly aviso = signal<{ tom: 'success' | 'danger'; texto: string } | null>(null);
  protected readonly ocupado = signal<number | null>(null);
  protected readonly lancarLinha = signal<LinhaExtrato | null>(null);
  protected readonly lCategoria = signal<number | null>(null);
  protected readonly lDescricao = signal('');
  protected readonly lCentro = signal<number | null>(null);
  protected readonly ignorarLinha = signal<LinhaExtrato | null>(null);
  protected readonly motivo = signal('');
  protected readonly erroDialogo = signal<string | null>(null);
  protected readonly excluindoLote = signal(false);

  protected readonly categoriasLancar = computed(() => {
    const l = this.lancarLinha();
    if (!l) return [];
    const tipo = l.valor > 0 ? 'RECEITA' : 'DESPESA';
    return this.opcoes().categorias.filter((c) => c.tipo === tipo && c.ativa);
  });

  protected escolherArquivo(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    this.resultado.set(null);
    this.erroImport.set(f ? problemaArquivo(f) : null);
    this.arquivo.set(f && !problemaArquivo(f) ? f : null);
  }

  protected importar(input: HTMLInputElement): void {
    const f = this.arquivo();
    const conta = this.contaImport() ?? this.filtro().conta;
    if (conta === null) return this.erroImport.set('Escolha a conta do extrato.');
    if (!f) return this.erroImport.set('Escolha o arquivo OFX ou CSV.');
    if (this.importando()) return;
    this.importando.set(true);
    this.erroImport.set(null);
    this.resultado.set(null);
    this.http
      .post<unknown>(apiUrl(EXTRATOS_API.importar), corpoImportacao(f, conta))
      .pipe(map(toImportacao), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.importando.set(false);
          this.resultado.set(r);
          this.arquivo.set(null);
          input.value = '';
          this.url.setFilters({ conta, status: null, lote: r.lote, de: null, ate: null });
          this.tentar.update((n) => n + 1);
        },
        error: (e: unknown) => {
          this.importando.set(false);
          this.erroImport.set(erroUsuarios(e, 'importar o extrato'));
        },
      });
  }

  protected excluirLote(): void {
    const lote = this.filtro().lote;
    if (!lote || this.excluindoLote()) return;
    this.excluindoLote.set(true);
    this.http
      .delete<unknown>(apiUrl(EXTRATOS_API.lote(lote)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.excluindoLote.set(false);
          this.resultado.set(null);
          this.aviso.set({ tom: 'success', texto: 'Importação excluída.' });
          this.url.setFilters({ lote: null });
        },
        error: (e: unknown) => {
          this.excluindoLote.set(false);
          this.aviso.set({ tom: 'danger', texto: erroUsuarios(e, 'excluir a importação') });
        },
      });
  }

  protected conciliar(l: LinhaExtrato, s: Sugestao): void {
    this.acao(l, this.http.post<unknown>(apiUrl(EXTRATOS_API.conciliar(l.id)), { idMovimento: s.idMovimento }), 'conciliar',
      s.situacao === 'PAGO' ? 'Linha conciliada.' : 'Linha conciliada e lançamento baixado.');
  }

  protected desfazer(l: LinhaExtrato): void {
    this.acao(l, this.http.post<unknown>(apiUrl(EXTRATOS_API.desfazer(l.id)), {}), 'desfazer',
      l.criouMovimento ? 'Desfeito: o lançamento criado foi cancelado.' : 'Desfeito: a linha voltou a ficar pendente.');
  }

  protected abrirLancar(l: LinhaExtrato): void {
    this.lancarLinha.set(l);
    this.lCategoria.set(null);
    this.lDescricao.set(l.descricao);
    this.lCentro.set(null);
    this.erroDialogo.set(null);
  }

  protected confirmarLancar(): void {
    const l = this.lancarLinha();
    if (!l) return;
    if (this.lCategoria() === null) return this.erroDialogo.set('Escolha a categoria.');
    this.acao(
      l,
      this.http.post<unknown>(apiUrl(EXTRATOS_API.lancar(l.id)), {
        idCategoria: this.lCategoria(),
        descricao: this.lDescricao().trim() || null,
        idFornecedor: null,
        idDepartamento: this.lCentro(),
      }),
      'lançar',
      'Lançamento criado e conciliado.',
      () => this.lancarLinha.set(null),
    );
  }

  protected abrirIgnorar(l: LinhaExtrato): void {
    this.ignorarLinha.set(l);
    this.motivo.set('');
    this.erroDialogo.set(null);
  }

  protected confirmarIgnorar(): void {
    const l = this.ignorarLinha();
    if (!l) return;
    this.acao(l, this.http.post<unknown>(apiUrl(EXTRATOS_API.ignorar(l.id)), { motivo: this.motivo().trim() || null }), 'ignorar',
      'Linha ignorada.', () => this.ignorarLinha.set(null));
  }

  private acao(l: LinhaExtrato, req: Observable<unknown>, verbo: string, sucesso: string, depois?: () => void): void {
    if (this.ocupado() !== null) return;
    this.ocupado.set(l.id);
    this.aviso.set(null);
    this.erroDialogo.set(null);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.ocupado.set(null);
        this.aviso.set({ tom: 'success', texto: sucesso });
        depois?.();
        this.tentar.update((n) => n + 1);
      },
      error: (e: unknown) => {
        this.ocupado.set(null);
        const msg = erroUsuarios(e, verbo);
        if (this.lancarLinha() || this.ignorarLinha()) this.erroDialogo.set(msg);
        else this.aviso.set({ tom: 'danger', texto: msg });
      },
    });
  }

  protected filtrar(campo: string, ev: Event): void {
    this.url.setFilters({ [campo]: (ev.target as HTMLInputElement | HTMLSelectElement).value || null });
  }

  protected trocarSituacao(s: StatusLinha | ''): void {
    this.url.setFilters({ status: s === 'PENDENTE' ? null : s || 'TODOS' });
  }

  protected idDe(ev: Event): number | null {
    const v = Number((ev.target as HTMLSelectElement).value);
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  protected dia(iso: string | null): Date | null {
    return iso ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null;
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
