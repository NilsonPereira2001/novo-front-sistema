import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import {
  CORES_PADRAO,
  CoresSistema,
  PALETAS_SUGERIDAS,
  aplicarCores,
  normalizarHex,
  paletaDasCores,
  problemaCor,
} from '../../../core/config/cores-sistema';
import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import { Aparencia, CONFIGURACOES_API, dataHoraLocal, toAparencia } from '../data/configuracoes-api';

/**
 * Cores do sistema: uma cor principal (botões, links) e uma escura (menu, títulos, login).
 * A prévia mostra o resultado antes de salvar; ao salvar, a cor vale para todos ao abrir o sistema.
 */
@Component({
  selector: 'app-aparencia-sistema',
  imports: [DatePipe, Alert, Icon, LoadError],
  templateUrl: './aparencia-sistema.html',
  styleUrl: './aparencia-sistema.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AparenciaSistema {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly paletas = PALETAS_SUGERIDAS;
  protected readonly padrao = CORES_PADRAO;

  private readonly recarga = signal(0);
  protected readonly estado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(CONFIGURACOES_API.aparencia)).pipe(map(toAparencia)), this.recarga);
  private readonly salva = signal<Aparencia | null>(null);
  protected readonly atual = computed(() => {
    const e = this.estado();
    return this.salva() ?? (e.status === 'ready' ? e.data : null);
  });

  /** Valores digitados (texto livre; a cor só vale se for #RRGGBB). */
  protected readonly principal = signal<string>(CORES_PADRAO.principal);
  protected readonly escura = signal<string>(CORES_PADRAO.escura);

  protected readonly erroPrincipal = computed(() => problemaCor('principal', this.principal()));
  protected readonly erroEscura = computed(() => problemaCor('escura', this.escura()));
  protected readonly principalValida = computed(() => (this.erroPrincipal() ? null : normalizarHex(this.principal())));
  protected readonly escuraValida = computed(() => (this.erroEscura() ? null : normalizarHex(this.escura())));

  /** Variáveis CSS aplicadas só na prévia. */
  protected readonly estiloPrevia = computed(() =>
    paletaDasCores({ principal: this.principalValida() ?? CORES_PADRAO.principal, escura: this.escuraValida() ?? CORES_PADRAO.escura }),
  );

  protected readonly mudou = computed(() => {
    const a = this.atual();
    if (!a) return false;
    return (normalizarHex(this.principal()) ?? '') !== (a.corPrincipal ?? CORES_PADRAO.principal) ||
      (normalizarHex(this.escura()) ?? '') !== (a.corEscura ?? CORES_PADRAO.escura);
  });
  protected readonly ehPadrao = computed(() => {
    const a = this.atual();
    return a !== null && a.corPrincipal === null && a.corEscura === null;
  });

  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  constructor() {
    // Ao carregar, os campos mostram as cores salvas.
    effect(() => {
      const e = this.estado();
      if (e.status === 'ready' && this.salva() === null) this.preencher(e.data);
    });
  }

  private preencher(a: Aparencia): void {
    this.principal.set(a.corPrincipal ?? CORES_PADRAO.principal);
    this.escura.set(a.corEscura ?? CORES_PADRAO.escura);
  }

  protected digitar(qual: 'principal' | 'escura', ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    (qual === 'principal' ? this.principal : this.escura).set(v.trim().toUpperCase());
    this.aviso.set(null);
  }

  protected escolherPaleta(p: { principal: string; escura: string }): void {
    this.principal.set(p.principal);
    this.escura.set(p.escura);
    this.aviso.set(null);
  }

  protected paletaAtiva(p: { principal: string; escura: string }): boolean {
    return normalizarHex(this.principal()) === p.principal && normalizarHex(this.escura()) === p.escura;
  }

  protected descartar(): void {
    const a = this.atual();
    if (a) this.preencher(a);
    this.erro.set(null);
  }

  protected salvar(): void {
    if (this.enviando() || this.erroPrincipal() || this.erroEscura()) return;
    const p = normalizarHex(this.principal());
    const e = normalizarHex(this.escura());
    // A cor igual à padrão é gravada como "padrão" (null): se o padrão mudar um dia, acompanha.
    this.enviar({ principal: p === CORES_PADRAO.principal ? null : p, escura: e === CORES_PADRAO.escura ? null : e }, 'Cores salvas. Elas valem para todos os usuários a partir da próxima vez que abrirem o sistema.');
  }

  protected restaurarPadrao(): void {
    if (this.enviando()) return;
    this.enviar({ principal: null, escura: null }, 'Cores padrão restauradas.');
  }

  private enviar(c: CoresSistema, mensagem: string): void {
    this.enviando.set(true);
    this.erro.set(null);
    this.aviso.set(null);
    this.http
      .put<unknown>(apiUrl(CONFIGURACOES_API.aparencia), { corPrincipal: c.principal, corEscura: c.escura })
      .pipe(map(toAparencia), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (a) => {
          this.enviando.set(false);
          this.salva.set(a);
          this.preencher(a);
          aplicarCores({ principal: a.corPrincipal, escura: a.corEscura });
          this.aviso.set(mensagem);
        },
        error: (err: unknown) => {
          this.enviando.set(false);
          this.erro.set(erroUsuarios(err, 'salvar as cores'));
        },
      });
  }

  protected recarregar(): void {
    this.recarga.update((n) => n + 1);
  }

  protected quando(iso: string | null): Date | null {
    return dataHoraLocal(iso);
  }
}
