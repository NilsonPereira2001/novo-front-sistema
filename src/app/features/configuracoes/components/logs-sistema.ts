import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { Pagination } from '../../../shared/components/pagination/pagination';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { loadFrom } from '../../../shared/data/load-state';
import { hojeIso } from '../../../shared/utils/datas';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  COLUNAS_LOG,
  CONFIGURACOES_API,
  DetalheErro,
  FiltroLog,
  LinhaLog,
  TIPOS_LOG,
  TipoLog,
  dataHoraLocal,
  paramsLog,
  toDetalheErro,
  toPaginaLog,
} from '../data/configuracoes-api';

/** Dia (AAAA-MM-DD) de `dias` atrás. */
export function diasAtras(dias: number, agora: Date = new Date()): string {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - dias);
  return hojeIso(d);
}

/**
 * Logs do sistema (somente consulta): acessos, relatórios gerados, deferimentos e erros.
 * Começa pelos últimos 30 dias; o erro abre com o detalhe técnico para enviar ao suporte.
 */
@Component({
  selector: 'app-logs-sistema',
  imports: [DatePipe, Alert, Dialog, Icon, LoadError, Pagination, SearchField],
  templateUrl: './logs-sistema.html',
  styleUrl: './logs-sistema.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogsSistema {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly tipos = TIPOS_LOG;
  protected readonly tamanhos = [20, 50, 100] as const;
  protected readonly hoje = hojeIso();

  protected readonly tipo = signal<TipoLog>('acessos');
  protected readonly filtro = signal<FiltroLog>({ de: diasAtras(30), ate: hojeIso(), texto: '' });
  protected readonly pagina = signal(0);
  protected readonly tamanho = signal(20);
  protected readonly colunas = computed(() => COLUNAS_LOG[this.tipo()]);
  protected readonly descricao = computed(() => this.tipos.find((t) => t.key === this.tipo())?.descricao ?? '');
  protected readonly erroPeriodo = computed(() => {
    const f = this.filtro();
    return f.de && f.ate && f.de > f.ate ? 'A data inicial é depois da final.' : null;
  });

  private readonly recarga = signal(0);
  private readonly consulta = computed(() => ({ tipo: this.tipo(), f: this.filtro(), p: this.pagina(), t: this.tamanho(), invalido: this.erroPeriodo() !== null }));
  protected readonly estado = loadFrom(
    this.consulta,
    (c) => this.http.get<unknown>(apiUrl(CONFIGURACOES_API.logs(c.tipo)), { params: paramsLog(c.invalido ? { ...c.f, de: '', ate: '' } : c.f, c.p, c.t) }).pipe(map((b) => toPaginaLog(c.tipo, b))),
    this.recarga,
  );
  protected readonly totalPaginas = computed(() => {
    const e = this.estado();
    return Math.max(1, Math.ceil((e.status === 'ready' ? e.data.total : 0) / this.tamanho()));
  });

  // Detalhe do erro
  protected readonly detalhe = signal<DetalheErro | null>(null);
  protected readonly abrindo = signal<number | null>(null);
  protected readonly erroDetalhe = signal<string | null>(null);
  protected readonly copiado = signal(false);

  protected trocarTipo(t: TipoLog): void {
    if (t === this.tipo()) return;
    this.tipo.set(t);
    this.pagina.set(0);
  }

  protected mudarData(campo: 'de' | 'ate', ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    this.filtro.update((f) => ({ ...f, [campo]: v }));
    this.pagina.set(0);
  }

  protected buscar(texto: string): void {
    this.filtro.update((f) => ({ ...f, texto }));
    this.pagina.set(0);
  }

  protected periodo(dias: number): void {
    this.filtro.update((f) => ({ ...f, de: diasAtras(dias), ate: hojeIso() }));
    this.pagina.set(0);
  }

  protected mudarTamanho(t: number): void {
    this.tamanho.set(t);
    this.pagina.set(0);
  }

  protected recarregar(): void {
    this.recarga.update((n) => n + 1);
  }

  protected data(iso: string | null): Date | null {
    return dataHoraLocal(iso);
  }

  protected abrirErro(l: LinhaLog): void {
    if (this.tipo() !== 'erros' || this.abrindo() !== null) return;
    this.abrindo.set(l.id);
    this.erroDetalhe.set(null);
    this.copiado.set(false);
    this.http
      .get<unknown>(apiUrl(CONFIGURACOES_API.erro(l.id)))
      .pipe(map(toDetalheErro), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.abrindo.set(null);
          this.detalhe.set(d);
        },
        error: (e: unknown) => {
          this.abrindo.set(null);
          this.erroDetalhe.set(erroUsuarios(e, 'abrir o registro'));
        },
      });
  }

  protected fecharDetalhe(): void {
    this.detalhe.set(null);
  }

  protected copiar(d: DetalheErro): void {
    const texto = [d.dataHora, d.origem, d.mensagem, d.detalhe].filter((v) => !!v).join('\n');
    navigator.clipboard?.writeText(texto).then(
      () => this.copiado.set(true),
      () => this.copiado.set(false),
    );
  }
}
