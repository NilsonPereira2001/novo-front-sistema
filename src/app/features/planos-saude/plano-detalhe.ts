import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TERMOS } from '../../core/config/terminologia';
import { apiUrl } from '../../core/http/api-url';
import { Alert } from '../../shared/components/alert/alert';
import { Icon } from '../../shared/components/icon/icon';
import { LoadError } from '../../shared/components/load-error/load-error';
import { loadFrom } from '../../shared/data/load-state';
import { formatarCnpj } from '../conveniadas/data/conveniadas-api';
import { erroUsuarios } from '../usuarios/data/usuarios.service';
import { ConferenciaPlano } from './components/conferencia-plano';
import { ProdutoDialog } from './components/produto-dialog';
import { VidasPlano } from './components/vidas-plano';
import { PLANOS_API, Plano, Produto, nomePlano, rotuloCobranca, rotuloFaixa, toPlano } from './data/planos-saude-api';

type Aba = 'produtos' | 'vidas' | 'conferencia' | 'dados';

/** Plano de saúde: produtos com faixas etárias, vidas, conferência do boleto (se há desconto) e dados. */
@Component({
  selector: 'app-plano-detalhe',
  imports: [CurrencyPipe, RouterLink, Alert, Icon, LoadError, ConferenciaPlano, ProdutoDialog, VidasPlano],
  templateUrl: './plano-detalhe.html',
  styleUrl: './planos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanoDetalhePage {
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly termos = TERMOS;
  protected readonly nome = nomePlano;
  protected readonly cnpj = formatarCnpj;
  protected readonly rotulo = rotuloCobranca;
  protected readonly faixa = rotuloFaixa;

  private readonly idNum = computed(() => Number(this.id()));
  private readonly tentar = signal(0);
  private readonly carregado = loadFrom(this.idNum, (i) => this.http.get<unknown>(apiUrl(PLANOS_API.plano(i))).pipe(map(toPlano)), this.tentar);
  private readonly atualizado = signal<Plano | null>(null);
  protected readonly estado = computed(() => {
    const e = this.carregado();
    const a = this.atualizado();
    return a && e.status === 'ready' ? { status: 'ready' as const, data: a } : e;
  });

  protected readonly aba = signal<Aba>('produtos');
  protected readonly aviso = signal<string | null>(null);
  protected readonly erro = signal<string | null>(null);
  protected readonly enviando = signal(false);

  // Diálogo de produto / reajuste
  protected readonly dialogo = signal<{ modo: 'produto' | 'reajuste'; produto: Produto | null } | null>(null);

  protected abrirProduto(p: Produto | null): void {
    this.aviso.set(null);
    this.dialogo.set({ modo: 'produto', produto: p });
  }

  protected abrirReajuste(p: Produto): void {
    this.aviso.set(null);
    this.dialogo.set({ modo: 'reajuste', produto: p });
  }

  protected salvo(p: Plano): void {
    const modo = this.dialogo()?.modo;
    this.dialogo.set(null);
    this.atualizado.set(p);
    this.aviso.set(modo === 'reajuste' ? 'Reajuste aplicado. Os novos valores valem a partir do próximo lançamento.' : 'Produto salvo.');
  }

  protected alternarSituacao(p: Plano): void {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.erro.set(null);
    this.aviso.set(null);
    this.http
      .post<unknown>(apiUrl(PLANOS_API.situacao(p.id)), { ativo: !p.ativo })
      .pipe(map(toPlano), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (n) => {
          this.enviando.set(false);
          this.atualizado.set(n);
          this.aviso.set(n.ativo ? 'Plano reativado.' : `Plano inativado.${n.cobranca === 'DESCONTO' ? ' As vidas deixam de ser descontadas enquanto ele estiver inativo.' : ''}`);
        },
        error: (e: unknown) => {
          this.enviando.set(false);
          this.erro.set(erroUsuarios(e, 'alterar a situação do plano'));
        },
      });
  }

  protected recarregar(): void {
    this.atualizado.set(null);
    this.tentar.update((n) => n + 1);
  }

  protected detalhes(p: Produto): string {
    return [p.acomodacao, p.cobertura, p.abrangencia].filter((x) => !!x).join(' · ') || 'Sem detalhes';
  }

  protected menorMaior(p: Produto): { menor: number; maior: number } | null {
    if (!p.faixas.length) return null;
    const v = p.faixas.map((f) => f.valor);
    return { menor: Math.min(...v), maior: Math.max(...v) };
  }
}
