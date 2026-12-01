import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';

import { BRANDING } from '../../../core/config/branding';
import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Barras } from '../../../shared/components/charts/barras';
import { TextField } from '../../../shared/components/form-fields/text-field';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { loadFrom } from '../../../shared/data/load-state';
import { salvarArquivo } from '../../financeiro/lancamentos/data/lancamentos.service';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { ItemMulti, MultiEscolha, ValorMulti } from './multi-escolha';
import {
  AGRUPAMENTOS,
  COLUNAS,
  ComSem,
  FILTRO_VAZIO,
  FiltroRelatorio,
  LISTAS_DE_ID,
  LinhaRelatorio,
  MESES,
  ORDENACOES,
  OpcaoRel,
  RELATORIO_ASSOCIADOS_API,
  colunasValidas,
  contarFiltros,
  descreverFiltros,
  errosDoFiltro,
  filhasDe,
  filtroDaUrl,
  htmlImpressao,
  nomeDoArquivo,
  paramsDaApi,
  queryDoFiltro,
  toOpcoes,
  toResultado,
} from './relatorio-associados-api';

const CHAVE_COLUNAS = 'relatorio-associados:colunas';
const TAMANHOS = [25, 50, 100] as const;
const MAX_IMPRESSAO = 5000;

type Lista = (typeof LISTAS_DE_ID)[number];

/**
 * Relatório de associados por filtros: monta os filtros, mostra o total, a contagem por
 * situação e por um agrupamento à escolha, a lista paginada com colunas escolhidas, e exporta
 * (Excel/CSV no servidor, PDF pela impressão do navegador). Filtros ficam na URL.
 */
@Component({
  selector: 'app-relatorio-associados',
  imports: [DecimalPipe, ReactiveFormsModule, RouterLink, Alert, Barras, TextField, Icon, LoadError, Pagination, MultiEscolha],
  templateUrl: './relatorio-associados.html',
  styleUrl: './relatorio-associados.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelatorioAssociadosPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly branding = inject(BRANDING);

  protected readonly termos = TERMOS;
  protected readonly meses = MESES;
  protected readonly ordenacoes = ORDENACOES;
  protected readonly agrupamentos = AGRUPAMENTOS;
  protected readonly todasColunas = COLUNAS;
  protected readonly tamanhos = TAMANHOS;

  // --- Formulário -----------------------------------------------------------------------
  private readonly lista = () => this.fb.control<readonly ValorMulti[]>([]);
  protected readonly form = this.fb.group({
    texto: this.fb.control(''),
    status: this.lista(),
    tiposVinculo: this.lista(),
    instituicoes: this.lista(),
    unidades: this.lista(),
    graduacoes: this.lista(),
    quadros: this.lista(),
    tiposSocio: this.lista(),
    formasPagamento: this.lista(),
    empresas: this.lista(),
    convenios: this.lista(),
    sexos: this.lista(),
    estadosCivis: this.lista(),
    estados: this.lista(),
    cidade: this.fb.control(''),
    bairro: this.fb.control(''),
    adesaoDe: this.fb.control(''),
    adesaoAte: this.fb.control(''),
    desligamentoDe: this.fb.control(''),
    desligamentoAte: this.fb.control(''),
    idadeMin: this.fb.control(''),
    idadeMax: this.fb.control(''),
    aniversarioMes: this.fb.control<number | null>(null),
    dependentes: this.fb.control<ComSem>(''),
    restricao: this.fb.control<ComSem>(''),
  });
  protected ctl(k: Lista | 'status'): FormControl<readonly ValorMulti[]> {
    return this.form.controls[k];
  }
  private readonly valorForm = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly errosForm = signal<string[]>([]);
  protected readonly filtrosAbertos = signal(true);

  // --- Opções ----------------------------------------------------------------------------
  private readonly tentarOpcoes = signal(0);
  protected readonly opcoesEstado = loadFrom(
    signal(0),
    () => this.http.get<unknown>(apiUrl(RELATORIO_ASSOCIADOS_API.opcoes)).pipe(map(toOpcoes)),
    this.tentarOpcoes,
  );
  protected readonly opcoes = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data : null;
  });
  private itens(l: readonly OpcaoRel[] | undefined): ItemMulti[] {
    return (l ?? []).map((o) => ({ valor: o.id, nome: o.nome }));
  }
  protected readonly itensStatus = computed(() => (this.opcoes()?.status ?? []).map((s) => ({ valor: s, nome: s })));
  protected readonly itensVinculo = computed(() => this.itens(this.opcoes()?.tiposVinculo));
  protected readonly itensInstituicao = computed(() =>
    this.itens(filhasDe(this.opcoes()?.instituicoes ?? [], (this.valorForm().tiposVinculo ?? []).map(Number))),
  );
  protected readonly itensUnidade = computed(() =>
    this.itens(filhasDe(this.opcoes()?.unidades ?? [], (this.valorForm().instituicoes ?? []).map(Number))),
  );
  protected readonly itensGraduacao = computed(() => this.itens(this.opcoes()?.graduacoes));
  protected readonly itensQuadro = computed(() => this.itens(this.opcoes()?.quadros));
  protected readonly itensTipoSocio = computed(() => this.itens(this.opcoes()?.tiposSocio));
  protected readonly itensForma = computed(() => this.itens(this.opcoes()?.formasPagamento));
  protected readonly itensEmpresa = computed(() => this.itens(this.opcoes()?.empresas));
  protected readonly itensConvenio = computed(() => this.itens(this.opcoes()?.convenios));
  protected readonly itensSexo = computed(() => this.itens(this.opcoes()?.sexos));
  protected readonly itensEstadoCivil = computed(() => this.itens(this.opcoes()?.estadosCivis));
  protected readonly itensUf = computed(() => this.itens(this.opcoes()?.estados));

  // --- Estado da URL ---------------------------------------------------------------------
  private readonly qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly filtro = computed(() => filtroDaUrl(this.qp()));
  /** Na URL a página começa em 1; aqui, em 0. */
  protected readonly pagina = computed(() => Math.max(0, (Number(this.qp().get('pagina')) || 1) - 1));
  protected readonly tamanho = computed(() => {
    const t = Number(this.qp().get('tamanho'));
    return (TAMANHOS as readonly number[]).includes(t) ? t : 25;
  });
  protected readonly ordenar = computed(() => {
    const o = this.qp().get('ordenar');
    return ORDENACOES.some((x) => x.key === o) ? (o as string) : 'nome';
  });
  protected readonly agrupar = computed(() => {
    const a = this.qp().get('agrupar');
    return AGRUPAMENTOS.some((x) => x.key === a) ? (a as string) : 'vinculo';
  });
  protected readonly nomeAgrupamento = computed(() => AGRUPAMENTOS.find((a) => a.key === this.agrupar())?.nome ?? '');
  protected readonly qtdFiltros = computed(() => contarFiltros(this.filtro()));
  protected readonly filtrosDescritos = computed(() => descreverFiltros(this.filtro(), this.opcoes()));

  // --- Resultado -------------------------------------------------------------------------
  private readonly tentar = signal(0);
  private readonly consulta = computed(() => ({
    filtro: this.filtro(),
    pagina: this.pagina(),
    tamanho: this.tamanho(),
    ordenar: this.ordenar(),
    agrupar: this.agrupar(),
  }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) =>
      this.http
        .get<unknown>(apiUrl(RELATORIO_ASSOCIADOS_API.consultar), {
          params: paramsDaApi(c.filtro, { pagina: c.pagina, tamanho: c.tamanho, ordenar: c.ordenar, agrupar: c.agrupar }),
        })
        .pipe(map(toResultado)),
    this.tentar,
  );
  private ultimo: ReturnType<typeof toResultado> | null = null;
  protected readonly resultado = computed(() => {
    const e = this.estado();
    if (e.status === 'ready') this.ultimo = e.data;
    return e.status === 'ready' ? e.data : e.status === 'loading' ? this.ultimo : null;
  });
  protected readonly carregando = computed(() => this.estado().status === 'loading');
  protected readonly erro = computed(() => {
    const e = this.estado();
    return e.status === 'error' ? e.kind : null;
  });
  protected readonly totalPaginas = computed(() => {
    const r = this.resultado();
    return r ? Math.max(1, Math.ceil(r.total / this.tamanho())) : 1;
  });

  // --- Colunas ---------------------------------------------------------------------------
  protected readonly colunas = signal<string[]>(colunasValidas(lerColunas()));
  protected readonly colunasVisiveis = computed(() => {
    const s = new Set(this.colunas());
    return COLUNAS.filter((c) => s.has(c.key));
  });

  // --- Ações -----------------------------------------------------------------------------
  protected readonly exportando = signal<'csv' | 'xls' | 'pdf' | null>(null);
  protected readonly erroExportar = signal<string | null>(null);

  constructor() {
    // A URL manda: ao mudar (voltar/avançar, link compartilhado), o formulário acompanha.
    effect(() => {
      const f = this.filtro();
      untracked(() => this.preencher(f));
    });
  }

  private preencher(f: FiltroRelatorio): void {
    this.form.setValue(
      {
        texto: f.texto,
        status: f.status,
        tiposVinculo: f.tiposVinculo,
        instituicoes: f.instituicoes,
        unidades: f.unidades,
        graduacoes: f.graduacoes,
        quadros: f.quadros,
        tiposSocio: f.tiposSocio,
        formasPagamento: f.formasPagamento,
        empresas: f.empresas,
        convenios: f.convenios,
        sexos: f.sexos,
        estadosCivis: f.estadosCivis,
        estados: f.estados,
        cidade: f.cidade,
        bairro: f.bairro,
        adesaoDe: f.adesaoDe,
        adesaoAte: f.adesaoAte,
        desligamentoDe: f.desligamentoDe,
        desligamentoAte: f.desligamentoAte,
        idadeMin: f.idadeMin === null ? '' : String(f.idadeMin),
        idadeMax: f.idadeMax === null ? '' : String(f.idadeMax),
        aniversarioMes: f.aniversarioMes,
        dependentes: f.dependentes,
        restricao: f.restricao,
      },
      { emitEvent: true },
    );
    this.form.markAsPristine();
  }

  /** Formulário → filtro. */
  private filtroDoForm(): FiltroRelatorio {
    const v = this.form.getRawValue();
    const ids = (l: readonly ValorMulti[]) => l.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    const idade = (s: string) => {
      const n = Number(s.trim());
      return s.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 130 ? n : null;
    };
    const f: Record<string, unknown> = { ...FILTRO_VAZIO };
    for (const k of LISTAS_DE_ID) f[k] = ids(v[k]);
    return {
      ...(f as unknown as FiltroRelatorio),
      texto: v.texto.trim(),
      status: v.status.map(String),
      cidade: v.cidade.trim(),
      bairro: v.bairro.trim(),
      adesaoDe: v.adesaoDe,
      adesaoAte: v.adesaoAte,
      desligamentoDe: v.desligamentoDe,
      desligamentoAte: v.desligamentoAte,
      idadeMin: idade(v.idadeMin),
      idadeMax: idade(v.idadeMax),
      aniversarioMes: v.aniversarioMes,
      dependentes: v.dependentes,
      restricao: v.restricao,
    };
  }

  protected gerar(): void {
    const f = this.filtroDoForm();
    const erros = errosDoFiltro(f);
    this.errosForm.set(erros);
    if (erros.length) return;
    this.navegar({ ...queryDoFiltro(f), ...this.extras({ pagina: null }) });
    if (window.matchMedia('(max-width: 64rem)').matches) this.filtrosAbertos.set(false);
  }

  protected limpar(): void {
    this.errosForm.set([]);
    this.preencher(FILTRO_VAZIO);
    this.navegar(this.extras({ pagina: null }));
  }

  protected setOrdenar(ev: Event): void {
    this.navegar({ ...queryDoFiltro(this.filtro()), ...this.extras({ ordenar: (ev.target as HTMLSelectElement).value, pagina: null }) });
  }

  protected setAgrupar(ev: Event): void {
    this.navegar({ ...queryDoFiltro(this.filtro()), ...this.extras({ agrupar: (ev.target as HTMLSelectElement).value }) });
  }

  protected setPagina(p: number): void {
    this.navegar({ ...queryDoFiltro(this.filtro()), ...this.extras({ pagina: p > 0 ? String(p + 1) : null }) });
  }

  protected setTamanho(t: number): void {
    this.navegar({ ...queryDoFiltro(this.filtro()), ...this.extras({ tamanho: String(t), pagina: null }) });
  }

  private extras(mudar: Record<string, string | null>): Record<string, string> {
    const base: Record<string, string | null> = {
      ordenar: this.ordenar() === 'nome' ? null : this.ordenar(),
      agrupar: this.agrupar() === 'vinculo' ? null : this.agrupar(),
      tamanho: this.tamanho() === 25 ? null : String(this.tamanho()),
      pagina: this.pagina() > 0 ? String(this.pagina() + 1) : null,
      ...mudar,
    };
    if (base['ordenar'] === 'nome') base['ordenar'] = null;
    if (base['agrupar'] === 'vinculo') base['agrupar'] = null;
    if (base['tamanho'] === '25') base['tamanho'] = null;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(base)) if (v !== null) out[k] = v;
    return out;
  }

  private navegar(queryParams: Record<string, string | string[]>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }

  protected recarregarOpcoes(): void {
    this.tentarOpcoes.update((n) => n + 1);
  }

  protected alternarColuna(key: string): void {
    const atual = this.colunas();
    const novo = atual.includes(key) ? atual.filter((k) => k !== key) : [...atual, key];
    if (novo.length === 0) return;
    const validas = colunasValidas(novo);
    this.colunas.set(validas);
    try {
      localStorage.setItem(CHAVE_COLUNAS, JSON.stringify(validas));
    } catch {
      /* armazenamento indisponível: vale só nesta visita */
    }
  }

  protected restaurarColunas(): void {
    this.colunas.set(colunasValidas([]));
    try {
      localStorage.removeItem(CHAVE_COLUNAS);
    } catch {
      /* ignorado */
    }
  }

  protected valor(l: LinhaRelatorio, key: string): string {
    return COLUNAS.find((c) => c.key === key)?.valor(l) ?? '';
  }

  // --- Exportação ------------------------------------------------------------------------

  protected exportar(formato: 'csv' | 'xls'): void {
    if (this.exportando()) return;
    this.exportando.set(formato);
    this.erroExportar.set(null);
    this.http
      .get(apiUrl(RELATORIO_ASSOCIADOS_API.exportar), {
        params: paramsDaApi(this.filtro(), { formato, colunas: this.colunas(), ordenar: this.ordenar() }),
        responseType: 'blob',
        observe: 'response',
      })
      .subscribe({
        next: (res) => {
          this.exportando.set(null);
          const nome = nomeDoArquivo(res.headers.get('Content-Disposition')) ?? `${TERMOS.membrosMin}.${formato}`;
          if (res.body) salvarArquivo(res.body, nome);
        },
        error: async (e: unknown) => {
          this.exportando.set(null);
          this.erroExportar.set(await mensagemDeBlob(e, 'exportar o relatório'));
        },
      });
  }

  /** Abre uma janela com o relatório formatado e chama a impressão (salvar como PDF). */
  protected async imprimir(): Promise<void> {
    if (this.exportando()) return;
    const total = this.resultado()?.total ?? 0;
    const janela = window.open('', '_blank');
    if (!janela) {
      this.erroExportar.set('O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente de novo.');
      return;
    }
    janela.document.write('<p style="font:14px system-ui;padding:24px">Preparando o relatório…</p>');
    this.exportando.set('pdf');
    this.erroExportar.set(null);
    try {
      const linhas: LinhaRelatorio[] = [];
      const limite = Math.min(total, MAX_IMPRESSAO);
      for (let p = 0; linhas.length < limite; p++) {
        const r = await firstValueFrom(
          this.http
            .get<unknown>(apiUrl(RELATORIO_ASSOCIADOS_API.consultar), {
              params: paramsDaApi(this.filtro(), { pagina: p, tamanho: 1000, ordenar: this.ordenar(), agrupar: '' }),
            })
            .pipe(map(toResultado)),
        );
        linhas.push(...r.linhas);
        if (r.linhas.length < 1000) break;
      }
      const html = htmlImpressao({
        titulo: `Relatório de ${TERMOS.membrosMin}`,
        empresa: this.branding.tenant.name,
        filtros: this.filtrosDescritos(),
        colunas: this.colunasVisiveis(),
        linhas: linhas.slice(0, MAX_IMPRESSAO),
        total,
        geradoEm: new Date(),
      });
      janela.document.open();
      janela.document.write(html);
      janela.document.close();
      janela.focus();
      setTimeout(() => janela.print(), 300);
    } catch (e) {
      janela.close();
      this.erroExportar.set(erroUsuarios(e, 'preparar a impressão'));
    } finally {
      this.exportando.set(null);
    }
  }

  protected readonly maxImpressao = MAX_IMPRESSAO;
}

function lerColunas(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_COLUNAS) ?? 'null');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

/** Com responseType blob, a mensagem de erro do servidor chega como Blob. */
async function mensagemDeBlob(e: unknown, acao: string): Promise<string> {
  if (e instanceof HttpErrorResponse && e.error instanceof Blob) {
    try {
      const texto = (await e.error.text()).trim();
      if (texto && e.status === 400 && texto.length < 400 && !texto.startsWith('{') && !texto.startsWith('<')) return texto;
      return erroUsuarios(new HttpErrorResponse({ status: e.status, error: texto }), acao);
    } catch {
      /* segue para a mensagem padrão */
    }
  }
  return erroUsuarios(e, acao);
}
