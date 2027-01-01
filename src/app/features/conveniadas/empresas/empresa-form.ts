import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { Opcao } from '../../../shared/data/opcao.model';
import { CadastroLookupsService } from '../../pessoas/cadastro-membro/data/cadastro-lookups.service';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { CONVENIADAS_API, Empresa, cnpjValido, corpoEmpresa, mascaraCnpj, toEmpresa, valorDoFormulario } from '../data/conveniadas-api';

/** Cadastro e edição da empresa conveniada (dados, convênio, responsável e endereço). */
@Component({
  selector: 'app-empresa-form',
  imports: [ReactiveFormsModule, RouterLink, Alert, Icon, LoadError],
  templateUrl: './empresa-form.html',
  styleUrl: '../conveniadas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmpresaFormPage {
  /** Ausente = nova empresa. */
  readonly id = input<string | undefined>(undefined);

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly lookups = inject(CadastroLookupsService);

  protected readonly editando = computed(() => !!this.id());
  private readonly idNum = computed(() => (this.id() ? Number(this.id()) : null));
  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(
    this.idNum,
    (i): Observable<Empresa | null> => (i ? this.http.get<unknown>(apiUrl(CONVENIADAS_API.empresa(i))).pipe(map(toEmpresa)) : of(null)),
    this.tentar,
  );
  protected readonly estados = toSignal(this.lookups.estados().pipe(catchError(() => of<Opcao[]>([]))), { initialValue: [] as Opcao[] });
  protected readonly dias = Array.from({ length: 28 }, (_, i) => i + 1);

  protected readonly form = this.fb.group({
    razaoSocial: '',
    nomeFantasia: '',
    cnpj: '',
    inscricaoEstadual: '',
    inscricaoMunicipal: '',
    cnae: '',
    contrato: '',
    dataInicio: '',
    dataFim: '',
    fimIndeterminado: true,
    diaVencimento: this.fb.control<number | null>(10),
    nomeResponsavel: '',
    cpfResponsavel: '',
    telefoneResponsavel: '',
    emailResponsavel: '',
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    idEstado: this.fb.control<number | null>(null),
  });
  protected readonly indeterminado = toSignal(this.form.controls.fimIndeterminado.valueChanges, { initialValue: true });
  protected readonly cpfAtual = signal<string | null>(null);

  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly tentouSalvar = signal(false);

  constructor() {
    effect(() => {
      const e = this.estado();
      if (e.status === 'ready') {
        this.form.reset(valorDoFormulario(e.data));
        this.cpfAtual.set(e.data?.cpfResponsavel ?? null);
      }
    });
  }

  protected mascararCnpj(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    this.form.controls.cnpj.setValue(mascaraCnpj(el.value), { emitEvent: false });
  }

  protected maiusculas(campo: 'razaoSocial' | 'nomeFantasia' | 'nomeResponsavel' | 'logradouro' | 'bairro' | 'cidade' | 'complemento' | 'contrato', ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const ini = el.selectionStart;
    const fim = el.selectionEnd;
    this.form.controls[campo].setValue(el.value.toUpperCase(), { emitEvent: false });
    el.setSelectionRange(ini, fim);
  }

  protected problema(campo: 'razaoSocial' | 'cnpj' | 'dataInicio' | 'dataFim'): string | null {
    if (!this.tentouSalvar()) return null;
    const v = this.form.getRawValue();
    switch (campo) {
      case 'razaoSocial': return v.razaoSocial.trim() ? null : 'Informe a razão social.';
      case 'cnpj': return !v.cnpj.trim() ? 'Informe o CNPJ.' : cnpjValido(v.cnpj) ? null : 'CNPJ inválido.';
      case 'dataInicio': return v.dataInicio ? null : 'Informe o início do convênio.';
      case 'dataFim':
        if (v.fimIndeterminado) return null;
        if (!v.dataFim) return 'Informe o fim ou marque prazo indeterminado.';
        return v.dataInicio && v.dataFim < v.dataInicio ? 'O fim é anterior ao início.' : null;
    }
  }

  protected salvar(): void {
    if (this.enviando()) return;
    this.tentouSalvar.set(true);
    if ((['razaoSocial', 'cnpj', 'dataInicio', 'dataFim'] as const).some((c) => this.problema(c))) {
      this.erro.set('Confira os campos destacados.');
      return;
    }
    const corpo = corpoEmpresa(this.form.getRawValue());
    const id = this.idNum();
    const req = id
      ? this.http.put<unknown>(apiUrl(CONVENIADAS_API.empresa(id)), corpo)
      : this.http.post<unknown>(apiUrl(CONVENIADAS_API.empresas), corpo);
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(map(toEmpresa), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (e) => {
        this.enviando.set(false);
        void this.router.navigate(['/conveniadas/empresas', e.id]);
      },
      error: (err: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(err, 'salvar a empresa'));
      },
    });
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
