import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  FOLHA_API,
  Rubrica,
  TipoRubrica,
  corpoRubrica,
  nomeCompetencia,
  proximaCompetencia,
  toFolha,
  toPrevisao,
  toResumos,
  toRubricas,
} from '../data/folha-api';

/** Folhas de pagamento por competência, abertura de nova folha e rubricas (proventos e descontos). */
@Component({
  selector: 'app-folhas-lista',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Dialog, Icon, LoadError],
  templateUrl: './folhas-lista.html',
  styleUrl: './folha.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FolhasListaPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly competencia = nomeCompetencia;
  protected readonly meses = Array.from({ length: 12 }, (_, i) => ({ n: i + 1, nome: nomeCompetencia(2000, i + 1).replace(' de 2000', '') }));
  private readonly anoAtual = new Date().getFullYear();
  protected readonly anos = [this.anoAtual + 1, this.anoAtual, this.anoAtual - 1, this.anoAtual - 2];

  private readonly tentar = signal(0);
  protected readonly estado = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FOLHA_API.folhas)).pipe(map(toResumos)), this.tentar);
  protected readonly previsao = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FOLHA_API.previsao)).pipe(map(toPrevisao)), this.tentar);
  protected readonly lista = computed(() => {
    const e = this.estado();
    return e.status === 'ready' ? e.data : [];
  });
  protected readonly previsto = computed(() => {
    const e = this.previsao();
    return e.status === 'ready' ? e.data : null;
  });

  // Nova folha
  protected readonly novaAberta = signal(false);
  protected readonly ano = signal(this.anoAtual);
  protected readonly mes = signal(new Date().getMonth() + 1);
  protected readonly copiar = signal(true);
  protected readonly criando = signal(false);
  protected readonly erroNova = signal<string | null>(null);

  protected abrirNova(): void {
    const p = proximaCompetencia(this.lista());
    this.ano.set(p.ano);
    this.mes.set(p.mes);
    this.copiar.set(this.lista().length > 0);
    this.erroNova.set(null);
    this.novaAberta.set(true);
  }

  protected criar(): void {
    if (this.criando()) return;
    this.criando.set(true);
    this.erroNova.set(null);
    this.http
      .post<unknown>(apiUrl(FOLHA_API.folhas), { ano: this.ano(), mes: this.mes(), copiarAnterior: this.copiar() })
      .pipe(map(toFolha), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (f) => {
          this.criando.set(false);
          this.novaAberta.set(false);
          void this.router.navigate(['/financas/folha', f.resumo.id]);
        },
        error: (e: unknown) => {
          this.criando.set(false);
          this.erroNova.set(erroUsuarios(e, 'abrir a folha'));
        },
      });
  }

  // Rubricas
  protected readonly rubricasAbertas = signal(false);
  private readonly recargaRubricas = signal(0);
  protected readonly rubricas = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(FOLHA_API.rubricas)).pipe(map(toRubricas)), this.recargaRubricas);
  protected readonly editandoRubrica = signal<Rubrica | null>(null);
  protected readonly rNome = signal('');
  protected readonly rTipo = signal<TipoRubrica>('PROVENTO');
  protected readonly rRecolher = signal(false);
  protected readonly rAtiva = signal(true);
  protected readonly salvandoRubrica = signal(false);
  protected readonly erroRubrica = signal<string | null>(null);

  protected editarRubrica(r: Rubrica | null): void {
    this.editandoRubrica.set(r);
    this.rNome.set(r?.nome ?? '');
    this.rTipo.set(r?.tipo ?? 'PROVENTO');
    this.rRecolher.set(r?.recolher ?? false);
    this.rAtiva.set(r?.ativa ?? true);
    this.erroRubrica.set(null);
  }

  protected salvarRubrica(): void {
    if (this.salvandoRubrica()) return;
    if (!this.rNome().trim()) {
      this.erroRubrica.set('Informe o nome da rubrica.');
      return;
    }
    const r = this.editandoRubrica();
    const corpo = corpoRubrica(this.rNome(), this.rTipo(), this.rRecolher(), this.rAtiva());
    this.salvandoRubrica.set(true);
    this.erroRubrica.set(null);
    (r ? this.http.put<unknown>(apiUrl(FOLHA_API.rubrica(r.id)), corpo) : this.http.post<unknown>(apiUrl(FOLHA_API.rubricas), corpo))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.salvandoRubrica.set(false);
          this.editarRubrica(null);
          this.recargaRubricas.update((n) => n + 1);
        },
        error: (e: unknown) => {
          this.salvandoRubrica.set(false);
          this.erroRubrica.set(erroUsuarios(e, 'salvar a rubrica'));
        },
      });
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected dia(iso: string | null): Date | null {
    return iso ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null;
  }

  protected recarregar(): void {
    this.tentar.update((n) => n + 1);
  }
}
