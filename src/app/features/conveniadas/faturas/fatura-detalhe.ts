import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../../../core/http/api-url';
import { Alert } from '../../../shared/components/alert/alert';
import { Dialog } from '../../../shared/components/dialog/dialog';
import { Icon } from '../../../shared/components/icon/icon';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { loadFrom } from '../../../shared/data/load-state';
import { FinancasExportar } from '../../financas/components/exportar';
import { erroUsuarios } from '../../usuarios/data/usuarios.service';
import {
  CONVENIADAS_API,
  Fatura,
  ItemFatura,
  agruparPorFuncionario,
  dia,
  formatarCnpj,
  hoje,
  nomeCompetencia,
  seloFatura,
  toFatura,
} from '../data/conveniadas-api';

type Acao = 'pagar' | 'estornar' | 'cancelar' | 'editar' | 'remover';

/**
 * Uma fatura de empresa conveniada: débitos por funcionário, demonstrativo para a empresa e ações
 * (receber, estornar, alterar vencimento, remover débito, cancelar).
 */
@Component({
  selector: 'app-fatura-detalhe',
  imports: [CurrencyPipe, DatePipe, RouterLink, Alert, Dialog, Icon, LoadError, FinancasExportar],
  templateUrl: './fatura-detalhe.html',
  styleUrl: '../conveniadas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FaturaDetalhePage {
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  private readonly idNum = computed(() => Number(this.id()));
  private readonly tentar = signal(0);
  private readonly carregado = loadFrom(this.idNum, (i) => this.http.get<unknown>(apiUrl(CONVENIADAS_API.fatura(i))).pipe(map(toFatura)), this.tentar);
  private readonly atualizado = signal<Fatura | null>(null);
  protected readonly estado = computed(() => {
    const e = this.carregado();
    const a = this.atualizado();
    return a && e.status === 'ready' ? { status: 'ready' as const, data: a } : e;
  });
  protected readonly grupos = computed(() => {
    const e = this.estado();
    return e.status === 'ready' ? agruparPorFuncionario(e.data.itens) : [];
  });

  protected readonly selo = seloFatura;
  protected readonly data = dia;
  protected readonly cnpj = formatarCnpj;
  protected readonly competenciaNome = nomeCompetencia;
  protected readonly hoje = hoje();
  protected readonly semParams = new HttpParams();

  protected readonly acao = signal<Acao | null>(null);
  protected readonly removendo = signal<ItemFatura | null>(null);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);

  // Campos dos diálogos
  protected readonly dataPagamento = signal(hoje());
  protected readonly observacao = signal('');
  protected readonly motivo = signal('');
  protected readonly vencimento = signal('');

  protected caminhoDemonstrativo(f: Fatura): string {
    return CONVENIADAS_API.demonstrativo(f.resumo.id);
  }

  protected abrir(a: Acao, f: Fatura, item: ItemFatura | null = null): void {
    this.erro.set(null);
    this.aviso.set(null);
    this.dataPagamento.set(hoje());
    this.observacao.set(a === 'editar' ? (f.observacao ?? '') : '');
    this.motivo.set('');
    this.vencimento.set(f.resumo.vencimento ?? '');
    this.removendo.set(item);
    this.acao.set(a);
  }

  protected fechar(): void {
    if (!this.enviando()) this.acao.set(null);
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected confirmar(f: Fatura): void {
    const a = this.acao();
    if (!a || this.enviando()) return;
    const id = f.resumo.id;
    let req: Observable<unknown>;
    let ok: string;
    switch (a) {
      case 'pagar':
        if (!this.dataPagamento()) return this.erro.set('Informe a data do pagamento.');
        if (this.dataPagamento() > this.hoje) return this.erro.set('A data do pagamento não pode ser futura.');
        req = this.http.post<unknown>(apiUrl(CONVENIADAS_API.pagamento(id)), {
          dataPagamento: this.dataPagamento(),
          observacao: this.observacao().trim() || null,
        });
        ok = 'Pagamento registrado. Os débitos dos funcionários foram baixados.';
        break;
      case 'estornar':
        req = this.http.post<unknown>(apiUrl(CONVENIADAS_API.estorno(id)), null);
        ok = 'Pagamento estornado. A fatura voltou a ficar em aberto.';
        break;
      case 'cancelar':
        if (!this.motivo().trim()) return this.erro.set('Informe o motivo do cancelamento.');
        req = this.http.post<unknown>(apiUrl(CONVENIADAS_API.cancelar(id)), { motivo: this.motivo().trim() });
        ok = 'Fatura cancelada. Cada débito voltou para o financeiro do funcionário.';
        break;
      case 'editar':
        if (!this.vencimento()) return this.erro.set('Informe o vencimento.');
        req = this.http.put<unknown>(apiUrl(CONVENIADAS_API.fatura(id)), { vencimento: this.vencimento(), observacao: this.observacao().trim() || null });
        ok = 'Fatura atualizada.';
        break;
      case 'remover': {
        const item = this.removendo();
        if (!item) return;
        req = this.http.delete<unknown>(apiUrl(CONVENIADAS_API.item(id, item.id)));
        ok = `Débito removido. Ele voltou para o financeiro de ${item.nome}.`;
        break;
      }
    }
    this.enviando.set(true);
    this.erro.set(null);
    req.pipe(map(toFatura), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (nova) => {
        this.enviando.set(false);
        this.atualizado.set(nova);
        this.acao.set(null);
        this.aviso.set(ok);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.erro.set(erroUsuarios(e, 'concluir a operação'));
      },
    });
  }

  protected recarregar(): void {
    this.atualizado.set(null);
    this.tentar.update((n) => n + 1);
  }

  protected tituloAcao(): string {
    switch (this.acao()) {
      case 'pagar': return 'Receber pagamento da empresa';
      case 'estornar': return 'Estornar pagamento';
      case 'cancelar': return 'Cancelar fatura';
      case 'editar': return 'Alterar fatura';
      case 'remover': return 'Remover débito da fatura';
      default: return '';
    }
  }
}
