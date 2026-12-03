import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { FinancasExportar } from '../components/exportar';
import { FINANCAS_API, lerValor, toOpcoesFinancas, tomSituacao, valorParaCampo } from '../data/financas-api';
import {
  FOLHA_API,
  Folha,
  ItemFolha,
  OpcaoColaborador,
  corpoLancamento,
  nomeCompetencia,
  rotuloPagamento,
  toColaboradores,
  toFolha,
  toRubricas,
} from '../data/folha-api';

/**
 * Uma folha: colaboradores com salário base, proventos e descontos lançados à mão, totais por rubrica,
 * fechamento (gera as contas a pagar) e reabertura.
 */
@Component({
  selector: 'app-folha-detalhe',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Dialog, Icon, LoadError, FinancasExportar],
  templateUrl: './folha-detalhe.html',
  styleUrl: './folha.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FolhaDetalhePage {
  /** Da rota `/financas/folha/:id`. */
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly competencia = nomeCompetencia;
  protected readonly rotuloPagamento = rotuloPagamento;
  protected readonly tom = tomSituacao;
  protected readonly idNum = computed(() => Number(this.id()));
  protected readonly caminhoArquivo = computed(() => FOLHA_API.arquivo(this.idNum()));
  protected readonly semParams = new HttpParams();

  private readonly tentar = signal(0);
  private readonly estado = loadFrom(this.idNum, (id) => this.http.get<unknown>(apiUrl(FOLHA_API.folha(id))).pipe(map(toFolha)), this.tentar);
  /** Resposta das ações (cada ação devolve a folha atualizada). */
  private readonly local = signal<Folha | null>(null);
  protected readonly folha = computed<Folha | null>(() => {
    const l = this.local();
    if (l && l.resumo.id === this.idNum()) return l;
    const e = this.estado();
    return e.status === 'ready' ? e.data : null;
  });
  protected readonly erroCarga = computed(() => {
    const e = this.estado();
    return e.status === 'error' ? e.kind : null;
  });
  protected readonly aberta = computed(() => this.folha()?.resumo.status === 'ABERTA');

  private readonly rubricasEstado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FOLHA_API.rubricas)).pipe(map(toRubricas)));
  protected readonly rubricas = computed(() => {
    const e = this.rubricasEstado();
    return e.status === 'ready' ? e.data.filter((r) => r.ativa) : [];
  });
  private readonly opcoesEstado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FINANCAS_API.opcoes)).pipe(map(toOpcoesFinancas)));
  protected readonly contas = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data.contas.filter((c) => c.ativa) : [];
  });
  protected readonly categoriasDespesa = computed(() => {
    const e = this.opcoesEstado();
    return e.status === 'ready' ? e.data.categorias.filter((c) => c.tipo === 'DESPESA' && c.ativa) : [];
  });

  protected readonly aviso = signal<{ tom: 'success' | 'danger'; texto: string } | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly expandido = signal<number | null>(null);

  // Lançamento em edição (no item expandido)
  protected readonly lRubrica = signal<number | null>(null);
  protected readonly lDescricao = signal('');
  protected readonly lValor = signal('');

  // Adicionar colaborador
  protected readonly fora = signal<readonly OpcaoColaborador[] | null>(null);
  protected readonly novoColaborador = signal<number | null>(null);

  // Fechamento
  protected readonly fechamentoAberto = signal(false);
  protected readonly fData = signal('');
  protected readonly fConta = signal<number | null>(null);
  protected readonly fCatSal = signal<number | null>(null);
  protected readonly fCatEnc = signal<number | null>(null);
  protected readonly fObs = signal('');
  protected readonly erroFechamento = signal<string | null>(null);
  protected readonly confirmarExclusao = signal(false);

  protected readonly qtdContasGeradas = computed(() => {
    const f = this.folha();
    if (!f) return 0;
    const recolher = new Set(f.itens.flatMap((i) => i.lancamentos.filter((l) => l.recolher).map((l) => l.idRubrica)));
    return f.itens.filter((i) => i.liquido > 0).length + recolher.size;
  });
  protected readonly somaBase = computed(() => (this.folha()?.itens ?? []).reduce((s, i) => s + i.salarioBase, 0));
  /** As contas geradas têm "MM/AAAA" na descrição. */
  protected readonly buscaContas = computed(() => {
    const r = this.folha()?.resumo;
    return r ? `${String(r.mes).padStart(2, '0')}/${r.ano}` : '';
  });
  protected readonly negativos = computed(() => (this.folha()?.itens ?? []).filter((i) => i.liquido < 0).map((i) => i.nome));

  protected alternar(i: ItemFolha): void {
    this.expandido.set(this.expandido() === i.id ? null : i.id);
    this.lRubrica.set(null);
    this.lDescricao.set('');
    this.lValor.set('');
  }

  protected salvarBase(i: ItemFolha, ev: Event): void {
    const texto = (ev.target as HTMLInputElement).value;
    const v = lerValor(texto);
    if (v === null || v === i.salarioBase) {
      (ev.target as HTMLInputElement).value = valorParaCampo(i.salarioBase);
      if (v === null && texto.trim()) this.aviso.set({ tom: 'danger', texto: 'Salário inválido. Use o formato 1.234,56.' });
      return;
    }
    this.executar(this.http.put<unknown>(apiUrl(FOLHA_API.item(this.idNum(), i.id)), { salarioBase: v }), 'salvar o salário', null);
  }

  protected lancar(i: ItemFolha): void {
    const v = lerValor(this.lValor());
    if (this.lRubrica() === null) return this.aviso.set({ tom: 'danger', texto: 'Escolha a rubrica.' });
    if (v === null || v <= 0) return this.aviso.set({ tom: 'danger', texto: 'Informe um valor maior que zero.' });
    this.executar(
      this.http.post<unknown>(apiUrl(FOLHA_API.lancamentos(this.idNum(), i.id)), corpoLancamento(this.lRubrica(), this.lDescricao(), this.lValor())),
      'lançar',
      null,
      () => {
        this.lDescricao.set('');
        this.lValor.set('');
      },
    );
  }

  protected removerLancamento(idLancamento: number): void {
    this.executar(this.http.delete(apiUrl(FOLHA_API.lancamento(this.idNum(), idLancamento))), 'remover o lançamento', null);
  }

  protected removerItem(i: ItemFolha): void {
    this.executar(this.http.delete(apiUrl(FOLHA_API.item(this.idNum(), i.id))), 'tirar o colaborador', `${i.nome} saiu desta folha.`);
  }

  protected carregarFora(): void {
    this.novoColaborador.set(null);
    this.http
      .get<unknown>(apiUrl(FOLHA_API.colaboradores(this.idNum())))
      .pipe(map(toColaboradores), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (l) => this.fora.set(l),
        error: (e: unknown) => this.aviso.set({ tom: 'danger', texto: erroUsuarios(e, 'listar os colaboradores') }),
      });
  }

  protected adicionar(): void {
    const id = this.novoColaborador();
    if (id === null) return;
    this.executar(this.http.post<unknown>(apiUrl(FOLHA_API.itens(this.idNum())), { idFuncionario: id }), 'incluir o colaborador', 'Colaborador incluído.', () =>
      this.fora.set(null),
    );
  }

  protected abrirFechamento(): void {
    const f = this.folha();
    if (!f) return;
    this.fData.set(f.resumo.dataPagamento ?? '');
    this.fConta.set(f.resumo.idConta ?? this.contas()[0]?.id ?? null);
    this.fCatSal.set(null);
    this.fCatEnc.set(null);
    this.fObs.set(f.observacao ?? '');
    this.erroFechamento.set(null);
    this.fechamentoAberto.set(true);
  }

  protected fechar(): void {
    if (!this.fData()) return this.erroFechamento.set('Informe a data de pagamento dos salários.');
    if (this.negativos().length > 0) return this.erroFechamento.set(`Líquido negativo: ${this.negativos().join(', ')}.`);
    this.erroFechamento.set(null);
    this.executar(
      this.http.post<unknown>(apiUrl(FOLHA_API.fechar(this.idNum())), {
        dataPagamento: this.fData(),
        idConta: this.fConta(),
        idCategoriaSalarios: this.fCatSal(),
        idCategoriaEncargos: this.fCatEnc(),
        observacao: this.fObs().trim() || null,
      }),
      'fechar a folha',
      'Folha fechada: as contas a pagar foram geradas.',
      () => this.fechamentoAberto.set(false),
      (msg) => this.erroFechamento.set(msg),
    );
  }

  protected reabrir(): void {
    this.executar(this.http.post<unknown>(apiUrl(FOLHA_API.reabrir(this.idNum())), {}), 'reabrir a folha', 'Folha reaberta: as contas a pagar geradas foram canceladas.');
  }

  protected excluir(): void {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    this.http
      .delete(apiUrl(FOLHA_API.folha(this.idNum())))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => void this.router.navigate(['/financas/folha']),
        error: (e: unknown) => {
          this.ocupado.set(false);
          this.confirmarExclusao.set(false);
          this.aviso.set({ tom: 'danger', texto: erroUsuarios(e, 'excluir a folha') });
        },
      });
  }

  /** Executa uma ação que devolve a folha atualizada (ou nada, e então recarrega). */
  private executar(req: Observable<unknown>, acao: string, sucesso: string | null, depois?: () => void, falha?: (m: string) => void): void {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    this.aviso.set(null);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (b) => {
        this.ocupado.set(false);
        if (b) this.local.set(toFolha(b));
        else {
          this.local.set(null);
          this.tentar.update((n) => n + 1);
        }
        if (sucesso) this.aviso.set({ tom: 'success', texto: sucesso });
        depois?.();
      },
      error: (e: unknown) => {
        this.ocupado.set(false);
        const msg = erroUsuarios(e, acao);
        if (falha) falha(msg);
        else this.aviso.set({ tom: 'danger', texto: msg });
      },
    });
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected idDe(ev: Event): number | null {
    const v = Number((ev.target as HTMLSelectElement).value);
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  }

  protected campo(v: number): string {
    return valorParaCampo(v);
  }

  protected dia(iso: string | null): Date | null {
    return iso ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null;
  }

  protected recarregar(): void {
    this.local.set(null);
    this.tentar.update((n) => n + 1);
  }
}
