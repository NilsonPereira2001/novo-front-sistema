import { IconName } from '../../shared/components/icon/icon';
import { TERMOS } from '../config/terminologia';

export interface NavItem {
  readonly label: string;
  /** Caminho absoluto da rota, sem a barra inicial (ex.: `pessoas`). */
  readonly path: string;
  readonly icon: IconName;
  /** Frase curta usada nos atalhos da tela Início e na página "em breve". */
  readonly description: string;
  /**
   * `false` enquanto o módulo não foi construído: a rota abre a página
   * "em breve". Ao implementar o módulo, troque para `true` e aponte a rota.
   */
  readonly available: boolean;
  /**
   * Perfis que podem ver o item. Vazio = todos os usuários autenticados.
   * Isto só esconde o menu; o backend continua sendo quem autoriza.
   */
  readonly roles?: readonly string[];
}

export interface NavGroup {
  /** `null` = itens soltos no topo do menu (ex.: Início). */
  readonly label: string | null;
  readonly items: readonly NavItem[];
}

/**
 * Menu do sistema. Fonte única para a sidebar, as rotas provisórias,
 * o título da barra superior e os atalhos da tela Início.
 */
export const NAVIGATION: readonly NavGroup[] = [
  {
    label: null,
    items: [
      {
        label: 'Início',
        path: 'inicio',
        icon: 'home',
        description: 'Visão geral e atalhos do sistema',
        available: true,
      },
      {
        label: 'Quadro de avisos',
        path: 'avisos',
        icon: 'megaphone',
        description: 'Comunicados para toda a equipe',
        available: true,
      },
      {
        label: 'Minha agenda',
        path: 'agenda',
        icon: 'calendar',
        description: 'Seus compromissos (só você vê)',
        available: true,
      },
      {
        label: 'Painel',
        path: 'painel',
        icon: 'bar-chart',
        description: `Indicadores dos ${TERMOS.membrosMin}`,
        available: true,
      },
      {
        label: `${TERMOS.membros} e dependentes`,
        path: 'pessoas',
        icon: 'users',
        // Funcionários ficam em Colaboradores; aqui só associados e dependentes.
        description: `Cadastro de ${TERMOS.membrosMin} e seus dependentes`,
        available: true,
      },
      {
        label: 'Colaboradores',
        path: 'colaboradores',
        icon: 'briefcase',
        description: 'Funcionários próprios e terceirizados',
        available: true,
      },
      {
        label: 'Diretoria',
        path: 'diretoria',
        icon: 'award',
        description: 'Pastas, diretores nomeados e gestões',
        available: true,
      },
    ],
  },
  {
    label: 'Financeiro',
    items: [
      {
        label: 'Painel financeiro',
        path: 'financeiro/painel',
        icon: 'bar-chart',
        description: 'Previsão, débitos e comparativo dos lançamentos',
        available: true,
      },
      {
        label: TERMOS.membros,
        path: 'financeiro/associados',
        icon: 'users',
        description: `Débitos, crédito e extrato dos ${TERMOS.membrosMin}`,
        available: true,
      },
      {
        label: 'Convênios',
        path: 'financeiro/convenios',
        icon: 'badge-check',
        description: 'Convênios, nativos e aderentes',
        available: true,
      },
      {
        label: 'Planos de saúde',
        path: 'planos-saude',
        icon: 'shield',
        description: 'Planos conveniados, produtos por faixa etária e vidas',
        available: true,
      },
      {
        label: 'Empresas conveniadas',
        path: 'conveniadas/empresas',
        icon: 'building',
        description: `Empresas que pagam a mensalidade dos funcionários ${TERMOS.membrosMin}`,
        available: true,
      },
      {
        label: 'Faturas de conveniadas',
        path: 'conveniadas/faturas',
        icon: 'receipt',
        description: 'Cobrança mensal das empresas conveniadas',
        available: true,
      },
      {
        label: 'Retornos da Caixa',
        path: 'financeiro/retornos',
        icon: 'upload',
        description: 'Retorno do débito em conta (SIACC 150): baixa dos débitos pagos',
        available: true,
      },
      {
        label: 'Pix Automático',
        path: 'financeiro/pix',
        icon: 'clock',
        description: `Débito mensal por Pix autorizado pelo ${TERMOS.membroMin}`,
        available: true,
      },
      {
        label: 'Lançamentos',
        path: 'financeiro/lancamentos',
        icon: 'receipt',
        description: 'Cobrança mensal: gerar, acompanhar, remessa e fechamento',
        available: true,
      },
      {
        label: 'Débitos',
        path: 'financeiro/debitos',
        icon: 'arrow-down-circle',
        description: `Valores em aberto dos ${TERMOS.membrosMin}`,
        available: false,
      },
      {
        label: 'Créditos',
        path: 'financeiro/creditos',
        icon: 'arrow-up-circle',
        description: 'Pagamentos e créditos recebidos',
        available: false,
      },
    ],
  },
  {
    label: 'Finanças da empresa',
    items: [
      {
        label: 'Painel de finanças',
        path: 'financas',
        icon: 'bar-chart',
        description: 'Saldos, contas a pagar e a receber e resultado do mês',
        available: true,
      },
      {
        label: 'Contas a pagar e receber',
        path: 'financas/lancamentos',
        icon: 'receipt',
        description: 'Despesas, receitas, parcelas e transferências entre contas',
        available: true,
      },
      {
        label: 'Fluxo de caixa',
        path: 'financas/fluxo',
        icon: 'refresh-cw',
        description: 'Realizado e projetado, por mês ou por dia',
        available: true,
      },
      {
        label: 'Resultado (DRE)',
        path: 'financas/resultado',
        icon: 'clipboard-list',
        description: 'Receitas menos despesas por categoria e mês',
        available: true,
      },
      {
        label: 'Folha de pagamento',
        path: 'financas/folha',
        icon: 'users',
        description: 'Salários, gratificações e descontos dos colaboradores',
        available: true,
      },
      {
        label: 'Extratos bancários',
        path: 'financas/extratos',
        icon: 'upload',
        description: 'Importar OFX/CSV e conciliar com as contas',
        available: true,
      },
      {
        label: 'Cadastros financeiros',
        path: 'financas/cadastros',
        icon: 'sliders',
        description: 'Contas bancárias, plano de contas e fornecedores',
        available: true,
      },
    ],
  },
  {
    label: 'Jurídico',
    items: [
      {
        label: 'Meu painel',
        path: 'juridico/meu-painel',
        icon: 'user-check',
        description: 'Para advogados: seu dia, seus processos e sua evolução',
        available: true,
      },
      {
        label: 'Painel jurídico',
        path: 'juridico/painel',
        icon: 'bar-chart',
        description: 'Processos, atendimentos, ranking e audiências',
        available: true,
      },
      {
        label: 'Pessoas',
        path: 'juridico/pessoas',
        icon: 'users',
        description: 'Ficha jurídica: processos, atendimentos, arquivos e procuração',
        available: true,
      },
      {
        label: 'Processos',
        path: 'juridico/processos',
        icon: 'scale',
        description: 'Acompanhamento dos processos jurídicos',
        available: true,
      },
      {
        label: 'Atendimentos',
        path: 'juridico/atendimentos',
        icon: 'message-square',
        description: `Atendimentos jurídicos aos ${TERMOS.membrosMin}`,
        available: true,
      },
      {
        label: 'Histórico de atividades',
        path: 'juridico/historico',
        icon: 'history',
        description: 'Linha do tempo das atividades jurídicas',
        available: false,
      },
    ],
  },
  {
    label: 'Saúde',
    items: [
      {
        label: 'Painel da saúde',
        path: 'saude',
        icon: 'bar-chart',
        description: 'Hoje, próximos dias e ocupação',
        available: true,
      },
      {
        label: 'Central de marcação',
        path: 'saude/central',
        icon: 'phone',
        description: 'Marcar consultas e exames (call center)',
        available: true,
      },
      {
        label: 'Agenda do dia',
        path: 'saude/agenda',
        icon: 'calendar',
        description: 'Recepção: chegada, falta e atendimento',
        available: true,
      },
      {
        label: 'Pacientes',
        path: 'saude/pacientes',
        icon: 'users',
        description: 'Ficha e prontuário',
        available: true,
      },
      {
        label: 'Agendas',
        path: 'saude/agendas',
        icon: 'clock',
        description: 'Dias e vagas dos profissionais',
        available: true,
      },
      {
        label: 'Serviços e profissionais',
        path: 'saude/cadastros',
        icon: 'sliders',
        description: 'Especialidades, exames e quem atende',
        available: true,
      },
    ],
  },
  {
    label: 'Complementares',
    items: [
      {
        label: 'Indicações',
        path: 'indicacoes',
        icon: 'user-plus',
        description: `Indicações de novos ${TERMOS.membrosMin}`,
        available: false,
      },
      {
        label: 'Documentos',
        path: 'documentos',
        icon: 'file-text',
        description: 'Emissão de declarações e documentos',
        available: false,
      },
      {
        label: 'Arquivos',
        path: 'arquivos',
        icon: 'folder',
        description: `Arquivos anexados aos ${TERMOS.membrosMin}`,
        available: false,
      },
      {
        label: 'Histórico cadastral',
        path: 'historico-cadastral',
        icon: 'clipboard-list',
        description: 'Alterações feitas nos cadastros',
        available: false,
      },
      {
        label: `Relatório de ${TERMOS.membrosMin}`,
        path: 'relatorios/associados',
        icon: 'bar-chart',
        description: `${TERMOS.membros} por filtros, com exportação em Excel, CSV e PDF`,
        available: true,
      },
      {
        label: 'Relatórios financeiros',
        path: 'relatorios/financeiro',
        icon: 'receipt',
        description: 'Lançamentos, convênios, extrato, inadimplentes, recebimentos e créditos',
        available: true,
      },
      {
        label: 'Relatórios jurídicos',
        path: 'relatorios/juridico',
        icon: 'scale',
        description: 'Processos, carteira por advogado, movimentações, audiências e atendimentos',
        available: true,
      },
    ],
  },
  {
    label: 'Administração',
    items: [
      {
        label: 'Usuários e permissões',
        path: 'administracao/usuarios',
        icon: 'key',
        description: 'Contas de acesso e perfis',
        available: true,
      },
      {
        label: 'Dados da empresa',
        path: 'administracao/empresa',
        icon: 'building',
        description: 'Identificação, imagens, sedes e termos',
        available: true,
      },
      {
        label: 'Configurações',
        path: 'administracao/configuracoes',
        icon: 'sliders',
        description: 'Tabelas de apoio, cores do sistema e logs',
        available: true,
      },
    ],
  },
];

/** Todos os itens do menu em uma lista. */
export const NAV_ITEMS: readonly NavItem[] = NAVIGATION.flatMap((group) => group.items);

/** Encontra o item do menu e seu grupo a partir de uma URL. */
export function findNavEntry(url: string): { group: NavGroup; item: NavItem } | null {
  const path = url.split(/[?#]/)[0].replace(/^\//, '');
  for (const group of NAVIGATION) {
    for (const item of group.items) {
      if (path === item.path || path.startsWith(item.path + '/')) {
        return { group, item };
      }
    }
  }
  return null;
}
