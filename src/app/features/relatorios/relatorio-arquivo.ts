import { HttpErrorResponse, HttpResponse } from '@angular/common/http';

import { salvarArquivo } from '../financeiro/lancamentos/data/lancamentos.service';
import { erroUsuarios } from '../usuarios/data/usuarios.service';
import { nomeDoArquivo } from './associados/relatorio-associados-api';

/**
 * Entrega de um arquivo de relatório: PDF na aba já aberta no clique (para não ser bloqueada),
 * demais formatos como download. Devolve o ID do relatório (cabeçalho X-Id-Relatorio).
 */
export function entregarArquivo(res: HttpResponse<Blob>, formato: string, janela: Window | null, nomePadrao: string): string | null {
  const id = res.headers.get('X-Id-Relatorio');
  if (!res.body) return id;
  if (formato === 'pdf' && janela && !janela.closed) {
    const url = URL.createObjectURL(res.body);
    janela.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } else {
    janela?.close();
    salvarArquivo(res.body, nomeDoArquivo(res.headers.get('Content-Disposition')) ?? `${nomePadrao}${id ? '-' + id : ''}.${formato}`);
  }
  return id;
}

/** Abre a aba do PDF já no clique, com um aviso enquanto o servidor gera. */
export function abrirAbaPdf(): Window | null {
  const janela = window.open('', '_blank');
  janela?.document.write('<p style="font:14px system-ui;padding:24px">Gerando o relatório…</p>');
  return janela;
}

/** Com responseType blob, a mensagem de erro do servidor chega como Blob. */
export async function mensagemDeBlob(e: unknown, acao: string): Promise<string> {
  if (e instanceof HttpErrorResponse && e.error instanceof Blob) {
    try {
      const texto = (await e.error.text()).trim();
      if (texto && (e.status === 400 || e.status === 500) && texto.length < 400 && !texto.startsWith('{') && !texto.startsWith('<')) return texto;
      return erroUsuarios(new HttpErrorResponse({ status: e.status, error: texto }), acao);
    } catch {
      /* segue para a mensagem padrão */
    }
  }
  return erroUsuarios(e, acao);
}
