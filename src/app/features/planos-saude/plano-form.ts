import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, map, of } from 'rxjs';

import { TERMOS } from '../../core/config/terminologia';
import { apiUrl } from '../../core/http/api-url';
import { Alert } from '../../shared/components/alert/alert';
import { Icon } from '../../shared/components/icon/icon';
import { LoadError } from '../../shared/components/load-error/load-error';
import { loadFrom } from '../../shared/data/load-state';
import { cnpjValido, mascaraCnpj } from '../conveniadas/data/conveniadas-api';
import { erroUsuarios } from '../usuarios/data/usuarios.service';
import { COBRANCAS, Cobranca, PLANOS_API, Plano, TipoEmpresa, corpoPlano, toPlano, valorPlanoForm } from './data/planos-saude-api';

/** Cadastro e edição do plano de saúde (operadora ou administradora) e do modelo de cobrança. */
@Component({
  selector: 'app-plano-form',
  imports: [ReactiveFormsModule, RouterLink, Alert, Icon, LoadError],
  templateUrl: './plano-form.html',
  styleUrl: './planos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanoFormPage {
  readonly id = input<string | undefined>(undefined);

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly termos = TERMOS;
  protected readonly cobrancas = COBRANCAS;
  protected readonly dias = Array.from({ length: 28 }, (_, i) => i + 1);
  protected readonly editando = computed(() => !!this.id());
  private readonly idNum = computed(() => (this.id() ? Number(this.id()) : null));
  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(
    this.idNum,
    (i): Observable<Plano | null> => (i ? this.http.get<unknown>(apiUrl(PLANOS_API.plano(i))).pipe(map(toPlano)) : of(null)),
    this.tentar,
  );

  protected readonly form = this.fb.group({
    nome: '',
    nomeFantasia: '',
    cnpj: '',
    ans: '',
    tipoEmpresa: this.fb.control<TipoEmpresa>('OPERADORA'),
    cobranca: this.fb.control<Cobranca | null>(null),
    nomeContato: '',
    telefone: '',
    email: '',
    site: '',
    diaVencimento: this.fb.control<number | null>(10),
    observacao: '',
  });
  protected readonly cobranca = toSignal(this.form.controls.cobranca.valueChanges, { initialValue: null as Cobranca | null });
  protected readonly cobrancaOriginal = signal<Cobranca | null>(null);
  protected readonly tentouSalvar = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);

  constructor() {
    effect(() => {
      const e = this.estado();
      if (e.status === 'ready') {
        this.form.reset(valorPlanoForm(e.data));
        this.cobrancaOriginal.set(e.data?.cobranca ?? null);
      }
    });
  }

  protected problema(campo: 'nome' | 'cnpj' | 'cobranca'): string | null {
    if (!this.tentouSalvar()) return null;
    const v = this.form.getRawValue();
    if (campo === 'nome') return v.nome.trim() ? null : 'Informe o nome (razão social).';
    if (campo === 'cnpj') return !v.cnpj.trim() || cnpjValido(v.cnpj) ? null : 'CNPJ inválido.';
    return v.cobranca ? null : `Escolha como o ${TERMOS.membroMin} paga.`;
  }

  protected mascararCnpj(ev: Event): void {
    this.form.controls.cnpj.setValue(mascaraCnpj((ev.target as HTMLInputElement).value), { emitEvent: false });
  }

  protected maiusculas(campo: 'nome' | 'nomeFantasia' | 'nomeContato', ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const ini = el.selectionStart;
    const fim = el.selectionEnd;
    this.form.controls[campo].setValue(el.value.toUpperCase(), { emitEvent: false });
    el.setSelectionRange(ini, fim);
  }

  protected salvar(): void {
    if (this.enviando()) return;
    this.tentouSalvar.set(true);
    if ((['nome', 'cnpj', 'cobranca'] as const).some((c) => this.problema(c))) return this.erro.set('Confira os campos destacados.');
    const corpo = corpoPlano(this.form.getRawValue());
    const id = this.idNum();
    const req = id ? this.http.put<unknown>(apiUrl(PLANOS_API.plano(id)), corpo) : this.http.post<unknown>(apiUrl(PLANOS_API.planos), corpo);
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(map(toPlano), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (p) => {
        this.enviando.set(false);
        void this.router.navigate(['/planos-saude', p.id]);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, 'salvar o plano'));
      },
    });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
