import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';

import { TERMOS } from '../../../core/config/terminologia';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { loadFrom } from '../../../shared/data/load-state';
import { Opcao } from '../../../shared/data/opcao.model';
import { CadastroLookupsService } from '../../pessoas/cadastro-membro/data/cadastro-lookups.service';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { ListaFaturas } from '../components/lista-faturas';
import {
  CONVENIADAS_API,
  Empresa,
  Funcionario,
  dia,
  formatarCnpj,
  hoje,
  nomeEmpresa,
  toEmpresa,
  toFuncionario,
  toFuncionarios,
  toPaginaFuncionarios,
  tomSituacao,
} from '../data/conveniadas-api';

type Aba = 'funcionarios' | 'faturas' | 'dados';

/** Empresa conveniada: funcionários associados (vincular/desvincular), faturas e dados do convênio. */
@Component({
  selector: 'app-empresa-detalhe',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Dialog, Icon, LoadError, Pagination, SearchField, ListaFaturas],
  templateUrl: './empresa-detalhe.html',
  styleUrl: '../conveniadas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmpresaDetalhePage {
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lookups = inject(CadastroLookupsService);

  protected readonly termos = TERMOS;
  protected readonly nome = nomeEmpresa;
  protected readonly cnpj = formatarCnpj;
  protected readonly data = dia;
  protected readonly tom = tomSituacao;
  protected readonly hoje = hoje();

  protected readonly idNum = computed(() => Number(this.id()));
  private readonly tentar = signal(0);
  private readonly carregada = loadFrom(this.idNum, (i) => this.http.get<unknown>(apiUrl(CONVENIADAS_API.empresa(i))).pipe(map(toEmpresa)), this.tentar);
  private readonly atualizada = signal<Empresa | null>(null);
  protected readonly estado = computed(() => {
    const e = this.carregada();
    const a = this.atualizada();
    return a && e.status === 'ready' ? { status: 'ready' as const, data: a } : e;
  });

  protected readonly aba = signal<Aba>('funcionarios');
  protected readonly aviso = signal<string | null>(null);

  // --- Funcionários ----------------------------------------------------------------------
  protected readonly tamanhos = [20, 50, 100];
  protected readonly tamanho = signal(20);
  protected readonly filtro = signal('');
  protected readonly pagina = signal(0);
  private readonly recargaFunc = signal(0);
  private readonly consultaFunc = computed(() => ({ id: this.idNum(), f: this.filtro(), p: this.pagina(), t: this.tamanho() }));
  protected readonly funcionarios = loadFrom(
    this.consultaFunc,
    (c) => {
      let params = new HttpParams().set('pagina', c.p).set('tamanho', c.t);
      if (c.f.trim()) params = params.set('filtro', c.f.trim());
      return this.http.get<unknown>(apiUrl(CONVENIADAS_API.funcionarios(c.id)), { params }).pipe(map(toPaginaFuncionarios));
    },
    this.recargaFunc,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.funcionarios();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });

  // Vincular
  protected readonly vinculando = signal(false);
  protected readonly busca = signal('');
  protected readonly escolhido = signal<Funcionario | null>(null);
  protected readonly candidatos = loadFrom(this.busca, (t): Observable<Funcionario[]> =>
    t.trim().length < 3
      ? of([])
      : this.http.get<unknown>(apiUrl(CONVENIADAS_API.disponiveis), { params: new HttpParams().set('filtro', t.trim()) }).pipe(map(toFuncionarios)),
  );

  // Desvincular
  protected readonly desvinculando = signal<Funcionario | null>(null);
  protected readonly formas = toSignal(this.lookups.formasPagamento().pipe(catchError(() => of<Opcao[]>([]))), { initialValue: [] as Opcao[] });
  protected readonly idForma = signal<number | null>(null);

  // Encerrar
  protected readonly encerrando = signal(false);
  protected readonly dataEncerramento = signal(hoje());
  protected readonly motivo = signal('');

  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected buscar(t: string): void {
    this.filtro.set(t);
    this.pagina.set(0);
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  protected abrirVinculo(): void {
    this.busca.set('');
    this.escolhido.set(null);
    this.erro.set(null);
    this.aviso.set(null);
    this.vinculando.set(true);
  }

  protected vincular(): void {
    const f = this.escolhido();
    if (!f || this.enviando()) return;
    this.executar(
      this.http.post<unknown>(apiUrl(CONVENIADAS_API.funcionarios(this.idNum())), { idAssociado: f.idAssociado }).pipe(map(toFuncionario)),
      'vincular o funcionário',
      (r) => {
        this.vinculando.set(false);
        this.aviso.set(`${r.nome} agora é funcionário desta empresa: a partir do próximo lançamento, a cobrança vai para a fatura da empresa.`);
        this.recargaFunc.update((n) => n + 1);
        this.recarregarEmpresa();
      },
    );
  }

  protected abrirDesvinculo(f: Funcionario): void {
    this.idForma.set(null);
    this.erro.set(null);
    this.aviso.set(null);
    this.desvinculando.set(f);
  }

  protected desvincular(): void {
    const f = this.desvinculando();
    if (!f || this.enviando()) return;
    if (this.idForma() === null) return this.erro.set('Escolha a forma de pagamento que o associado passa a usar.');
    this.executar(
      this.http.post<unknown>(apiUrl(CONVENIADAS_API.desvincular(f.idAssociado)), { idFormaPagamento: this.idForma() }).pipe(map(toFuncionario)),
      'desvincular o funcionário',
      (r) => {
        this.desvinculando.set(null);
        this.aviso.set(`${r.nome} saiu da empresa e continua ${TERMOS.membroMin}, pagando por ${r.formaPagamento ?? 'outra forma'}.`);
        this.recargaFunc.update((n) => n + 1);
        this.recarregarEmpresa();
      },
    );
  }

  protected abrirEncerramento(): void {
    this.dataEncerramento.set(hoje());
    this.motivo.set('');
    this.erro.set(null);
    this.aviso.set(null);
    this.encerrando.set(true);
  }

  protected encerrar(): void {
    if (this.enviando()) return;
    this.executar(
      this.http.post<unknown>(apiUrl(CONVENIADAS_API.encerrar(this.idNum())), { data: this.dataEncerramento() || null, motivo: this.motivo().trim() || null }).pipe(map(toEmpresa)),
      'encerrar o convênio',
      (e) => {
        this.encerrando.set(false);
        this.atualizada.set(e);
        this.aviso.set('Convênio encerrado. Os funcionários ainda vinculados voltam a ser cobrados diretamente; desvincule-os para escolher a forma de pagamento de cada um.');
      },
    );
  }

  protected reativar(): void {
    if (this.enviando()) return;
    this.aviso.set(null);
    this.executar(this.http.post<unknown>(apiUrl(CONVENIADAS_API.reativar(this.idNum())), null).pipe(map(toEmpresa)), 'reativar o convênio', (e) => {
      this.atualizada.set(e);
      this.aviso.set('Convênio reativado.');
    });
  }

  private executar<T>(req: Observable<T>, acao: string, ok: (r: T) => void): void {
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.enviando.set(false);
        ok(r);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, acao));
      },
    });
  }

  private recarregarEmpresa(): void {
    this.atualizada.set(null);
    this.tentar.update((n) => n + 1);
  }

  protected recarregar(): void {
    this.recarregarEmpresa();
    this.recargaFunc.update((n) => n + 1);
  }

  protected endereco(e: Empresa): string {
    return [[e.logradouro, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, [e.cidade, e.uf].filter(Boolean).join(' / '), e.cep ? 'CEP ' + e.cep : null]
      .filter((p) => !!p)
      .join(' · ') || '—';
  }
}
