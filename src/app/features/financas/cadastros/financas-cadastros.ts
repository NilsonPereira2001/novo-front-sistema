import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { hojeIso } from '../../../shared/utils/datas';
import { applyMask } from '../../../shared/utils/masks';
import { formatTelefone } from '../../../shared/utils/telefone';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  Categoria,
  Conta,
  FINANCAS_API,
  Fornecedor,
  TIPOS_CONTA,
  TipoConta,
  corpoCategoria,
  corpoConta,
  corpoFornecedor,
  rotuloTipoConta,
  toCategorias,
  toContas,
  toFornecedores,
  toOpcoesFinancas,
  valorParaCampo,
} from '../data/financas-api';

type Aba = 'contas' | 'categorias' | 'fornecedores';

/**
 * Cadastros das finanças: contas (com saldo de partida e a conta que recebe as mensalidades),
 * plano de contas (categorias e subcategorias de receita e despesa) e fornecedores.
 * Nada é excluído: o que não se usa mais fica inativo, para não perder o histórico.
 */
@Component({
  selector: 'app-financas-cadastros',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, Alert, Dialog, Icon, LoadError],
  templateUrl: './financas-cadastros.html',
  styleUrl: './financas-cadastros.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinancasCadastrosPage {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly aba = computed<Aba>(() => {
    const a = this.params().get('aba');
    return a === 'categorias' || a === 'fornecedores' ? a : 'contas';
  });
  protected readonly abas: readonly { key: Aba; nome: string }[] = [
    { key: 'contas', nome: 'Contas' },
    { key: 'categorias', nome: 'Categorias' },
    { key: 'fornecedores', nome: 'Fornecedores' },
  ];
  protected readonly tiposConta = TIPOS_CONTA;
  protected readonly tipoConta = rotuloTipoConta;
  protected readonly hoje = hojeIso();
  protected readonly aviso = signal<string | null>(null);

  // --- Dados ---------------------------------------------------------------------------
  private readonly recarga = signal(0);
  protected readonly contas = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FINANCAS_API.contas)).pipe(map(toContas)), this.recarga);
  protected readonly categorias = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FINANCAS_API.categorias)).pipe(map(toCategorias)), this.recarga);
  protected readonly busca = signal('');
  protected readonly inativos = signal(false);
  private readonly consultaForn = computed(() => ({ t: this.busca().trim(), i: this.inativos() }));
  protected readonly fornecedores = loadFrom(
    this.consultaForn,
    (c) => {
      let p = new HttpParams().set('inativos', c.i);
      if (c.t) p = p.set('texto', c.t);
      return this.http.get<unknown>(apiUrl(FINANCAS_API.fornecedores), { params: p }).pipe(map(toFornecedores));
    },
    this.recarga,
  );
  private readonly bancosEstado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FINANCAS_API.opcoes)).pipe(map((b) => toOpcoesFinancas(b).bancos)));
  protected readonly bancos = computed(() => {
    const e = this.bancosEstado();
    return e.status === 'ready' ? e.data : [];
  });
  protected readonly principais = computed(() => {
    const e = this.categorias();
    return e.status === 'ready' ? e.data.filter((c) => c.idPai === null) : [];
  });
  protected readonly categoriasPorTipo = computed(() => {
    const e = this.categorias();
    const l = e.status === 'ready' ? e.data : [];
    return [
      { tipo: 'RECEITA' as const, nome: 'Receitas', itens: l.filter((c) => c.tipo === 'RECEITA') },
      { tipo: 'DESPESA' as const, nome: 'Despesas', itens: l.filter((c) => c.tipo === 'DESPESA') },
    ];
  });

  // --- Edição ----------------------------------------------------------------------------
  protected readonly editor = signal<Aba | null>(null);
  protected readonly idEditando = signal<number | null>(null);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly tentou = signal(false);

  protected readonly formConta = this.fb.group({
    nome: '',
    tipo: this.fb.control<TipoConta>('CORRENTE'),
    idBanco: this.fb.control<number | null>(null),
    agencia: '',
    numero: '',
    saldoInicial: '0,00',
    dataSaldoInicial: hojeIso(),
    recebeAssociados: false,
    ativa: true,
  });
  protected readonly formCategoria = this.fb.group({
    nome: '',
    tipo: this.fb.control<'RECEITA' | 'DESPESA'>('DESPESA'),
    idPai: this.fb.control<number | null>(null),
    ativa: true,
  });
  protected readonly formFornecedor = this.fb.group({
    nome: '',
    documento: '',
    telefone: '',
    email: '',
    chavePix: '',
    observacao: '',
    ativo: true,
  });
  private readonly tipoCategoria = toSignal(this.formCategoria.controls.tipo.valueChanges, { initialValue: 'DESPESA' as const });
  protected readonly paisDoTipo = computed(() => this.principais().filter((c) => c.tipo === this.tipoCategoria() && c.id !== this.idEditando()));
  private readonly tipoContaAtual = toSignal(this.formConta.controls.tipo.valueChanges, { initialValue: 'CORRENTE' as TipoConta });
  protected readonly ehCaixa = computed(() => this.tipoContaAtual() === 'CAIXA');

  protected readonly tituloEditor = computed(() => {
    const novo = this.idEditando() === null;
    switch (this.editor()) {
      case 'contas':
        return novo ? 'Nova conta' : 'Editar conta';
      case 'categorias':
        return novo ? 'Nova categoria' : 'Editar categoria';
      case 'fornecedores':
        return novo ? 'Novo fornecedor' : 'Editar fornecedor';
      default:
        return '';
    }
  });

  protected trocarAba(a: Aba): void {
    this.aviso.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { aba: a === 'contas' ? null : a }, queryParamsHandling: 'merge' });
  }

  protected abrirConta(c: Conta | null): void {
    this.formConta.reset({
      nome: c?.nome ?? '',
      tipo: c?.tipo ?? 'CORRENTE',
      idBanco: c?.idBanco ?? null,
      agencia: c?.agencia ?? '',
      numero: c?.numero ?? '',
      saldoInicial: c ? (c.saldoInicial < 0 ? '-' : '') + valorParaCampo(Math.abs(c.saldoInicial)) : '0,00',
      dataSaldoInicial: c?.dataSaldoInicial ?? hojeIso(),
      recebeAssociados: c?.recebeAssociados ?? false,
      ativa: c?.ativa ?? true,
    });
    this.abrir('contas', c?.id ?? null);
  }

  protected abrirCategoria(c: Categoria | null, tipo: 'RECEITA' | 'DESPESA' = 'DESPESA', idPai: number | null = null): void {
    this.formCategoria.reset({ nome: c?.nome ?? '', tipo: c?.tipo ?? tipo, idPai: c?.idPai ?? idPai, ativa: c?.ativa ?? true });
    this.abrir('categorias', c?.id ?? null);
  }

  protected abrirFornecedor(f: Fornecedor | null): void {
    this.formFornecedor.reset({
      nome: f?.nome ?? '',
      documento: f?.documento ? applyMask('documento', f.documento) : '',
      telefone: f?.telefone ? formatTelefone(f.telefone) : '',
      email: f?.email ?? '',
      chavePix: f?.chavePix ?? '',
      observacao: f?.observacao ?? '',
      ativo: f?.ativo ?? true,
    });
    this.abrir('fornecedores', f?.id ?? null);
  }

  private abrir(a: Aba, id: number | null): void {
    this.idEditando.set(id);
    this.erro.set(null);
    this.tentou.set(false);
    this.aviso.set(null);
    this.editor.set(a);
  }

  protected mascarar(controle: 'documento' | 'telefone', ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    this.formFornecedor.controls[controle].setValue(applyMask(controle, v), { emitEvent: false });
  }

  protected salvar(): void {
    this.tentou.set(true);
    const a = this.editor();
    const id = this.idEditando();
    if (!a || this.enviando()) return;
    let req: Observable<unknown>;
    if (a === 'contas') {
      const v = this.formConta.getRawValue();
      if (!v.nome.trim()) return this.erro.set('Informe o nome da conta.');
      if (!v.dataSaldoInicial) return this.erro.set('Informe a data do saldo inicial.');
      if (v.recebeAssociados && !v.ativa) return this.erro.set('Uma conta inativa não pode receber as mensalidades.');
      req = this.enviar(id === null ? FINANCAS_API.contas : FINANCAS_API.conta(id), id === null, corpoConta(v));
    } else if (a === 'categorias') {
      const v = this.formCategoria.getRawValue();
      if (!v.nome.trim()) return this.erro.set('Informe o nome da categoria.');
      req = this.enviar(id === null ? FINANCAS_API.categorias : FINANCAS_API.categoria(id), id === null, corpoCategoria(v.nome, v.tipo, v.idPai, v.ativa));
    } else {
      const v = this.formFornecedor.getRawValue();
      if (!v.nome.trim()) return this.erro.set('Informe o nome do fornecedor.');
      const doc = v.documento.replace(/\D/g, '');
      if (doc && doc.length !== 11 && doc.length !== 14) return this.erro.set('CPF ou CNPJ incompleto.');
      if (v.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) return this.erro.set('E-mail inválido.');
      req = this.enviar(id === null ? FINANCAS_API.fornecedores : FINANCAS_API.fornecedor(id), id === null, corpoFornecedor(v));
    }
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.enviando.set(false);
        this.editor.set(null);
        this.aviso.set(id === null ? 'Cadastro criado.' : 'Alterações salvas.');
        this.recarga.update((n) => n + 1);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, 'salvar'));
      },
    });
  }

  private enviar(caminho: string, novo: boolean, corpo: Record<string, unknown>): Observable<unknown> {
    return novo ? this.http.post<unknown>(apiUrl(caminho), corpo) : this.http.put<unknown>(apiUrl(caminho), corpo);
  }

  protected fechar(): void {
    if (!this.enviando()) this.editor.set(null);
  }

  protected recarregar(): void {
    this.recarga.update((n) => n + 1);
  }

  protected dia(iso: string | null): Date | null {
    return iso ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null;
  }

  protected doc(d: string | null): string {
    return d ? applyMask('documento', d) : '—';
  }

  protected tel(t: string | null): string {
    return t ? formatTelefone(t) : '';
  }
}
