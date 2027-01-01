import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, map, of } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { loadFrom } from '../../../shared/data/load-state';
import { dia, hoje, tomSituacao } from '../../conveniadas/data/conveniadas-api';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { PLANOS_API, PessoaAdesao, Plano, Vida, chavePessoa, toPaginaVidas, toPessoas, toVida, valorNaIdade } from '../data/planos-saude-api';

type Acao = 'aderir' | 'excluir' | 'alterar';

/** Vidas do plano (titulares e dependentes): incluir, excluir, reativar, trocar produto e carteirinha. */
@Component({
  selector: 'app-vidas-plano',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Dialog, Icon, LoadError, Pagination, SearchField],
  templateUrl: './vidas-plano.html',
  styleUrl: '../planos.scss',
  host: { style: 'display: flex; flex-direction: column; gap: var(--space-4)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VidasPlano {
  readonly plano = input.required<Plano>();
  /** Avisa o pai para atualizar contagens. */
  readonly mudou = output<void>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly termos = TERMOS;
  protected readonly data = dia;
  protected readonly tom = tomSituacao;
  protected readonly hoje = hoje();
  protected readonly tamanhos = [20, 50, 100];
  protected readonly tamanho = signal(20);
  protected readonly pagina = signal(0);
  protected readonly filtro = signal('');
  protected readonly ativas = signal<'true' | 'false' | ''>('true');
  protected readonly idProduto = signal<number | null>(null);
  private readonly tentar = signal(0);
  protected readonly produtosAtivos = computed(() => this.plano().produtosLista.filter((p) => p.ativo));

  private readonly consulta = computed(() => ({ id: this.plano().id, f: this.filtro(), a: this.ativas(), pr: this.idProduto(), p: this.pagina(), t: this.tamanho() }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) => {
      let params = new HttpParams().set('pagina', c.p).set('tamanho', c.t);
      if (c.f.trim()) params = params.set('filtro', c.f.trim());
      if (c.a) params = params.set('ativas', c.a);
      if (c.pr) params = params.set('produto', c.pr);
      return this.http.get<unknown>(apiUrl(PLANOS_API.vidas(c.id)), { params }).pipe(map(toPaginaVidas));
    },
    this.tentar,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.estado();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });

  // Ações
  protected readonly acao = signal<Acao | null>(null);
  protected readonly alvo = signal<Vida | null>(null);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  // Aderir
  protected readonly busca = signal('');
  protected readonly escolhida = signal<PessoaAdesao | null>(null);
  protected readonly produtoAdesao = signal<number | null>(null);
  protected readonly carteiraNova = signal('');
  protected readonly dataInclusao = signal(hoje());
  protected readonly candidatos = loadFrom(this.busca, (t): Observable<PessoaAdesao[]> =>
    t.trim().length < 3 ? of([]) : this.http.get<unknown>(apiUrl(PLANOS_API.pessoas), { params: new HttpParams().set('filtro', t.trim()) }).pipe(map(toPessoas)),
  );
  protected readonly valorPrevisto = computed(() => {
    const p = this.plano().produtosLista.find((x) => x.id === this.produtoAdesao());
    const pessoa = this.escolhida();
    return p && pessoa ? valorNaIdade(p.faixas, pessoa.idade) : null;
  });

  // Excluir / alterar
  protected readonly dataExclusao = signal(hoje());
  protected readonly motivo = signal('');
  protected readonly produtoNovo = signal<number | null>(null);
  protected readonly carteira = signal('');

  protected readonly chave = chavePessoa;

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  protected filtrar(campo: 'filtro' | 'ativas' | 'produto', v: string): void {
    if (campo === 'filtro') this.filtro.set(v);
    else if (campo === 'ativas') this.ativas.set(v as 'true' | 'false' | '');
    else this.idProduto.set(v ? Number(v) : null);
    this.pagina.set(0);
  }

  protected abrir(a: Acao, v: Vida | null = null): void {
    this.erro.set(null);
    this.aviso.set(null);
    this.alvo.set(v);
    if (a === 'aderir') {
      this.busca.set('');
      this.escolhida.set(null);
      this.produtoAdesao.set(this.produtosAtivos().length === 1 ? this.produtosAtivos()[0].id : null);
      this.carteiraNova.set('');
      this.dataInclusao.set(hoje());
    } else if (a === 'excluir') {
      this.dataExclusao.set(hoje());
      this.motivo.set('');
    } else if (v) {
      this.produtoNovo.set(v.idProduto);
      this.carteira.set(v.numeroCarteira ?? '');
    }
    this.acao.set(a);
  }

  protected fechar(): void {
    if (!this.enviando()) this.acao.set(null);
  }

  protected confirmar(): void {
    const a = this.acao();
    if (!a || this.enviando()) return;
    if (a === 'aderir') {
      const p = this.escolhida();
      if (!p) return this.erro.set(`Escolha o ${TERMOS.membroMin} ou dependente.`);
      if (!this.produtoAdesao()) return this.erro.set('Escolha o produto.');
      return this.enviar(
        this.http.post<unknown>(apiUrl(PLANOS_API.aderir), {
          idProduto: this.produtoAdesao(),
          idAssociado: p.idAssociado,
          idDependente: p.idDependente,
          numeroCarteira: this.carteiraNova().trim() || null,
          dataInclusao: this.dataInclusao() || null,
        }),
        'incluir no plano',
        (vd) => `${vd.nome} incluído em ${vd.produto}.${this.plano().cobranca === 'DESCONTO' ? ' O valor entra no próximo lançamento do mês.' : ''}`,
      );
    }
    const v = this.alvo();
    if (!v) return;
    if (a === 'excluir') {
      return this.enviar(
        this.http.post<unknown>(apiUrl(PLANOS_API.exclusao(v.id)), { data: this.dataExclusao() || null, motivo: this.motivo().trim() || null }),
        'excluir do plano',
        (vd) => `${vd.nome} excluído do plano.`,
      );
    }
    // alterar: produto e/ou carteira
    const reqs: Observable<unknown>[] = [];
    if (this.produtoNovo() && this.produtoNovo() !== v.idProduto) reqs.push(this.http.post<unknown>(apiUrl(PLANOS_API.trocarProduto(v.id)), { idProduto: this.produtoNovo() }));
    if ((this.carteira().trim() || null) !== v.numeroCarteira) reqs.push(this.http.post<unknown>(apiUrl(PLANOS_API.carteira(v.id)), { numeroCarteira: this.carteira().trim() || null }));
    if (!reqs.length) return this.acao.set(null);
    this.enviarEmSequencia(reqs, v);
  }

  protected reativar(v: Vida): void {
    if (this.enviando()) return;
    this.aviso.set(null);
    this.erro.set(null);
    this.enviar(this.http.post<unknown>(apiUrl(PLANOS_API.reativar(v.id)), null), 'reativar', (vd) => `${vd.nome} voltou ao plano.`);
  }

  private enviar(req: Observable<unknown>, acao: string, ok: (v: Vida) => string): void {
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(map(toVida), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (vd) => {
        this.enviando.set(false);
        this.acao.set(null);
        this.aviso.set(ok(vd));
        this.tentar.update((n) => n + 1);
        this.mudou.emit();
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, acao));
      },
    });
  }

  private enviarEmSequencia(reqs: Observable<unknown>[], v: Vida): void {
    const [primeiro, ...resto] = reqs;
    if (!resto.length) return this.enviar(primeiro, 'salvar', () => `Dados de ${v.nome} atualizados.`);
    this.enviando.set(true);
    primeiro.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.enviando.set(false);
        this.enviarEmSequencia(resto, v);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, 'salvar'));
      },
    });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
