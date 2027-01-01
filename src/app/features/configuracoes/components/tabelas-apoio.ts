import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, map, of } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { SearchField } from '../../../shared/components/search-field/search-field';
import { loadFrom } from '../../../shared/data/load-state';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  CONFIGURACOES_API,
  GRUPOS_TABELA,
  ItemTabela,
  NOME_MAX,
  SIGLA_MAX,
  TabelaApoio,
  corpoItem,
  filtrarItens,
  toItem,
  toItens,
  toTabelas,
} from '../data/configuracoes-api';

/**
 * Tabelas de apoio: as listas dos campos de seleção dos cadastros (graduação, quadro, unidade…).
 * Incluir, renomear e excluir (o back só exclui o que não está em uso).
 */
@Component({
  selector: 'app-tabelas-apoio',
  imports: [ReactiveFormsModule, RouterLink, Alert, Dialog, Icon, LoadError, SearchField],
  templateUrl: './tabelas-apoio.html',
  styleUrl: './tabelas-apoio.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabelasApoio {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly nomeMax = NOME_MAX;
  protected readonly siglaMax = SIGLA_MAX;

  private readonly recargaCatalogo = signal(0);
  protected readonly catalogo = loadFrom(signal(0), () => this.http.get<unknown>(apiUrl(CONFIGURACOES_API.tabelas)).pipe(map(toTabelas)), this.recargaCatalogo);
  private readonly tabelas = computed(() => {
    const e = this.catalogo();
    return e.status === 'ready' ? e.data : [];
  });
  protected readonly grupos = computed(() =>
    GRUPOS_TABELA.map((g) => ({ ...g, tabelas: this.tabelas().filter((t) => t.grupo === g.key) })).filter((g) => g.tabelas.length > 0),
  );

  /** Tabela aberta: a primeira do catálogo até o usuário escolher outra. */
  protected readonly chave = linkedSignal<readonly TabelaApoio[], string | null>({
    source: this.tabelas,
    computation: (ts, anterior) => (anterior?.value && ts.some((t) => t.chave === anterior.value) ? anterior.value : (ts[0]?.chave ?? null)),
  });
  protected readonly tabela = computed(() => this.tabelas().find((t) => t.chave === this.chave()) ?? null);

  private readonly recarga = signal(0);
  protected readonly itens = loadFrom(
    this.chave,
    (c) => (c ? this.http.get<unknown>(apiUrl(CONFIGURACOES_API.tabela(c))).pipe(map(toItens)) : of<ItemTabela[]>([])),
    this.recarga,
  );
  protected readonly busca = linkedSignal({ source: this.chave, computation: () => '' });
  protected readonly visiveis = computed(() => {
    const e = this.itens();
    return e.status === 'ready' ? filtrarItens(e.data, this.busca()) : [];
  });

  /** Itens da tabela "pai" (ex.: instituições, ao editar uma unidade). */
  private readonly chavePai = computed(() => this.tabela()?.chavePai ?? null);
  private readonly paisEstado = loadFrom(
    this.chavePai,
    (c) => (c ? this.http.get<unknown>(apiUrl(CONFIGURACOES_API.tabela(c))).pipe(map(toItens)) : of<ItemTabela[]>([])),
    this.recarga,
  );
  protected readonly pais = computed(() => {
    const e = this.paisEstado();
    return e.status === 'ready' ? e.data : [];
  });

  protected readonly aviso = signal<string | null>(null);

  // --- Edição -----------------------------------------------------------------------------
  protected readonly editando = signal<ItemTabela | 'novo' | null>(null);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly form = this.fb.group({ nome: '', sigla: '', idPai: this.fb.control<number | null>(null) });
  protected readonly bloqueiaNome = computed(() => {
    const e = this.editando();
    const t = this.tabela();
    return e !== null && e !== 'novo' && (e.protegido || (t !== null && !t.renomeavel));
  });

  // --- Exclusão ---------------------------------------------------------------------------
  protected readonly excluindo = signal<ItemTabela | null>(null);
  protected readonly erroExclusao = signal<string | null>(null);

  protected escolher(chave: string): void {
    this.aviso.set(null);
    this.chave.set(chave);
  }

  protected escolherPorEvento(ev: Event): void {
    this.escolher((ev.target as HTMLSelectElement).value);
  }

  protected abrir(item: ItemTabela | null): void {
    this.form.reset({ nome: item?.nome ?? '', sigla: item?.sigla ?? '', idPai: item?.idPai ?? null });
    this.erro.set(null);
    this.aviso.set(null);
    this.editando.set(item ?? 'novo');
  }

  protected fechar(): void {
    if (!this.enviando()) this.editando.set(null);
  }

  protected salvar(): void {
    const t = this.tabela();
    const e = this.editando();
    if (!t || e === null || this.enviando()) return;
    const v = this.form.getRawValue();
    if (!v.nome.trim()) return this.erro.set('Informe o nome.');
    if (t.chavePai && v.idPai === null) return this.erro.set(`Escolha: ${t.tituloPai ?? 'a que pertence'}.`);
    const corpo = corpoItem(t, v);
    const req: Observable<unknown> =
      e === 'novo'
        ? this.http.post<unknown>(apiUrl(CONFIGURACOES_API.tabela(t.chave)), corpo)
        : this.http.put<unknown>(apiUrl(CONFIGURACOES_API.item(t.chave, e.id)), corpo);
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(map(toItem), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (item) => {
        this.enviando.set(false);
        this.editando.set(null);
        this.aviso.set(e === 'novo' ? `"${item.nome}" incluído.` : 'Alterações salvas.');
        this.recarga.update((n) => n + 1);
      },
      error: (err: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(err, 'salvar o item'));
      },
    });
  }

  protected pedirExclusao(item: ItemTabela): void {
    this.aviso.set(null);
    this.erroExclusao.set(null);
    this.excluindo.set(item);
  }

  protected fecharExclusao(): void {
    if (!this.enviando()) this.excluindo.set(null);
  }

  protected confirmarExclusao(): void {
    const t = this.tabela();
    const item = this.excluindo();
    if (!t || !item || this.enviando()) return;
    this.enviando.set(true);
    this.erroExclusao.set(null);
    this.http
      .delete(apiUrl(CONFIGURACOES_API.item(t.chave, item.id)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.excluindo.set(null);
          this.aviso.set(`"${item.nome}" excluído.`);
          this.recarga.update((n) => n + 1);
        },
        error: (err: unknown) => {
          this.enviando.set(false);
          this.erroExclusao.set(erroUsuarios(err, 'excluir o item'));
        },
      });
  }

  protected recarregar(): void {
    this.recargaCatalogo.update((n) => n + 1);
    this.recarga.update((n) => n + 1);
  }

  protected maiusculas(campo: 'nome' | 'sigla', ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const inicio = el.selectionStart;
    const fim = el.selectionEnd;
    this.form.controls[campo].setValue(el.value.toUpperCase(), { emitEvent: false });
    el.setSelectionRange(inicio, fim);
  }
}
