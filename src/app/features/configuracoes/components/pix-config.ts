import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  PIX_CONFIG_API,
  PixConfigTela,
  RETENTATIVAS,
  TIPOS_CONTA,
  TOKEN_CAIXA,
  corpoCertificado,
  corpoPixConfig,
  problemaCertificado,
  toPixConfig,
  toTeste,
  urlHttps,
} from '../data/pix-config-api';

function https(c: AbstractControl): ValidationErrors | null {
  return urlHttps(String(c.value ?? '')) ? null : { https: true };
}

/**
 * Credenciais e conta do Pix Automático, preenchidas na tela (no lugar do .env).
 * Client secret, certificado e senha vão criptografados para o servidor e não voltam para a tela.
 */
@Component({
  selector: 'app-pix-config',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, Alert, Icon, LoadError],
  templateUrl: './pix-config.html',
  styleUrl: './pix-config.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PixConfig {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly tipos = TIPOS_CONTA;
  protected readonly retentativas = RETENTATIVAS;
  protected readonly tokenCaixa = TOKEN_CAIXA;

  private readonly recarga = signal(0);
  protected readonly estado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(PIX_CONFIG_API.config)).pipe(map(toPixConfig)), this.recarga);
  private readonly salvo = signal<PixConfigTela | null>(null);
  protected readonly atual = computed(() => {
    const e = this.estado();
    return this.salvo() ?? (e.status === 'ready' ? e.data : null);
  });

  protected readonly form = this.fb.group({
    ativo: false,
    apiUrl: ['', [https, Validators.maxLength(300)]],
    tokenUrl: ['', [https, Validators.maxLength(300)]],
    clientId: ['', Validators.maxLength(200)],
    clientSecret: ['', Validators.maxLength(500)],
    agencia: ['', Validators.pattern(/^[\d\s.-]{0,8}$/)],
    conta: ['', Validators.pattern(/^[\d\s.-]{0,24}$/)],
    tipoConta: 'CORRENTE',
    diaVencimento: this.fb.control<number | null>(10, [Validators.min(1), Validators.max(28)]),
    retentativa: 'NAO_PERMITE',
    objeto: ['', Validators.maxLength(35)],
  });

  protected readonly salvando = signal(false);
  protected readonly ocupado = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly erro = signal<string | null>(null);
  protected readonly teste = signal<{ ok: boolean; mensagem: string } | null>(null);

  // Certificado
  protected readonly arquivo = signal<File | null>(null);
  protected readonly senhaCert = signal('');
  protected readonly erroCert = signal<string | null>(null);

  constructor() {
    effect(() => {
      const c = this.atual();
      if (c) this.preencher(c);
    });
  }

  private preencher(c: PixConfigTela): void {
    this.form.reset({
      ativo: c.ativo,
      apiUrl: c.apiUrl,
      tokenUrl: c.tokenUrl,
      clientId: c.clientId,
      clientSecret: '',
      agencia: c.agencia,
      conta: c.conta,
      tipoConta: c.tipoConta,
      diaVencimento: c.diaVencimento,
      retentativa: c.retentativa,
      objeto: c.objeto,
    });
  }

  protected doAmbiente(c: PixConfigTela, campo: string): boolean {
    return c.doAmbiente.includes(campo);
  }

  protected usarToken(url: string): void {
    this.form.controls.tokenUrl.setValue(url);
    this.form.controls.tokenUrl.markAsDirty();
  }

  protected salvar(): void {
    if (this.form.invalid || this.salvando()) {
      this.form.markAllAsTouched();
      return;
    }
    this.executar('salvar', this.http.put<unknown>(apiUrl(PIX_CONFIG_API.config), corpoPixConfig(this.form.getRawValue())), 'Configuração do Pix salva.');
  }

  protected escolherCert(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0] ?? null;
    const p = f ? problemaCertificado(f) : null;
    this.erroCert.set(p);
    this.arquivo.set(f && !p ? f : null);
  }

  protected enviarCert(input: HTMLInputElement): void {
    const f = this.arquivo();
    if (!f) return this.erroCert.set('Escolha o certificado.');
    this.executar('cert', this.http.post<unknown>(apiUrl(PIX_CONFIG_API.certificado), corpoCertificado(f, this.senhaCert())), 'Certificado guardado.', () => {
      this.arquivo.set(null);
      this.senhaCert.set('');
      input.value = '';
    });
  }

  protected removerCert(): void {
    this.executar('remover', this.http.delete<unknown>(apiUrl(PIX_CONFIG_API.certificado)), 'Certificado removido.');
  }

  protected gerarWebhook(jaTinha: boolean): void {
    this.executar('webhook', this.http.post<unknown>(apiUrl(PIX_CONFIG_API.webhook), null),
      jaTinha ? 'Novo segredo gerado. Registre o webhook de novo na tela do Pix Automático.' : 'Segredo do webhook gerado. Agora registre o webhook na tela do Pix Automático.');
  }

  protected testar(): void {
    if (this.ocupado()) return;
    this.ocupado.set('teste');
    this.teste.set(null);
    this.http
      .post<unknown>(apiUrl(PIX_CONFIG_API.teste), null)
      .pipe(map(toTeste), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (t) => {
          this.ocupado.set(null);
          this.teste.set(t);
        },
        error: (e: unknown) => {
          this.ocupado.set(null);
          this.teste.set({ ok: false, mensagem: erroUsuarios(e, 'testar a conexão') });
        },
      });
  }

  private executar(chave: string, req: Observable<unknown>, ok: string, depois?: () => void): void {
    if (this.ocupado()) return;
    this.ocupado.set(chave);
    this.salvando.set(chave === 'salvar');
    this.aviso.set(null);
    this.erro.set(null);
    this.erroCert.set(null);
    req.pipe(map(toPixConfig), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => {
        this.ocupado.set(null);
        this.salvando.set(false);
        this.salvo.set(c);
        this.teste.set(null);
        this.aviso.set(ok);
        depois?.();
      },
      error: (e: unknown) => {
        this.ocupado.set(null);
        this.salvando.set(false);
        const m = erroUsuarios(e, 'salvar');
        if (chave === 'cert') this.erroCert.set(m);
        else this.erro.set(m);
      },
    });
  }

  protected recarregar(): void {
    this.salvo.set(null);
    this.recarga.update((n) => n + 1);
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }
}
