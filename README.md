# Gestão de Associados — Frontend

Novo frontend do sistema de gestão de associados, em **Angular 21** (componentes standalone, signals, formulários reativos). O backend é o Spring Boot existente, com PostgreSQL.

> **Etapa atual:** login integrado, layout principal (menu lateral + barra superior), tela Início, listagem de Pessoas e cadastro de membro. Os demais módulos (Financeiro, Jurídico etc.) abrem uma página "em breve" até serem implementados.

## Como rodar

```bash
npm install
npm start          # http://localhost:4200
```

Em desenvolvimento, todas as chamadas ao backend usam o prefixo `/backend`, que o `proxy.conf.json` remove antes de encaminhar ao Spring Boot em `http://localhost:8081`. Por exemplo, `/backend/api/auth/login` vira `:8081/api/auth/login`, e `/backend/pessoas/listar/filtradas/paginada` vira `:8081/pessoas/listar/filtradas/paginada`. O prefixo evita conflito entre os caminhos do backend e as telas do Angular, que também usam `/pessoas`. Suba o backend antes de testar.

```bash
npm run build      # build de produção
npm test           # testes unitários (Vitest)
```

## Estrutura

```
src/
├── environments/              # URL da API, endpoints de auth e identidade visual
├── styles/                    # tokens (cores, fontes), base e formulários globais
└── app/
    ├── core/
    │   ├── auth/
    │   │   ├── guards/        # authGuard (área protegida), guestGuard (login)
    │   │   ├── interceptors/  # cookies/Bearer na API, 401 → sessão expirada
    │   │   ├── models/        # tipos de sessão, usuário e erros
    │   │   └── services/      # AuthService, adaptador do contrato, lembrar usuário
    │   ├── config/            # token BRANDING (marca da contratante e da plataforma)
    │   └── navigation/        # menu do sistema: fonte única para sidebar, rotas e atalhos
    ├── layout/
    │   ├── auth-layout/       # tela dividida: identidade + formulário
    │   └── main-layout/       # área autenticada: sidebar/ + topbar/ + conteúdo
    ├── features/
    │   ├── auth/login/        # tela de login
    │   ├── auth/access-denied/
    │   ├── home/              # tela Início
    │   ├── pessoas/           # lista única, aguardando deferimento (data/ = API)
    │   └── coming-soon/       # página provisória dos módulos ainda não construídos
    └── shared/
        ├── components/        # ícones, alertas, logomarca, paginação, busca, erro de carga
        ├── data/              # Pagina<T>, estado de carga, filtros na URL
        ├── pipes/             # cpf
        └── validators/
```

## Menu e novos módulos

O menu fica em `src/app/core/navigation/navigation.ts`. Cada item tem rótulo, rota, ícone, descrição e `available`.

Para implementar um módulo:

1. Crie a feature em `src/app/features/<modulo>/`.
2. Declare a rota real em `app.routes.ts`, como filha do layout principal.
3. Marque o item como `available: true` no menu. Enquanto estiver `false`, a rota abre a página "em breve".

Para restringir um item a certos perfis, use `roles: ['ADMIN']`. Isso só esconde o item no menu: a permissão continua sendo validada pelo backend.

## Identidade visual

- **Nomenclatura dos membros:** cada empresa chama os seus membros de um jeito, como "Associado" ou "Afiliado". O termo fica em `terminologia`, no `src/environments/environment.base.ts`. Todos os textos fixos usam esse termo, inclusive o nome do sistema ("Gestão de Associados" ou "Gestão de Afiliados"). Os nomes que vêm do banco, como os tipos de pessoa, já chegam com a nomenclatura de cada empresa.

- Cores, fontes, raios, sombras e medidas do layout: `src/styles/_tokens.scss`.
- Padrões de página reaproveitáveis (cabeçalho, cartões, etiquetas): `src/styles/_layout.scss`.
- Nome do sistema, empresa contratante e assinatura da WorkTec: `branding` em `src/environments/environment.base.ts`.
- Logomarca da contratante: coloque o arquivo em `public/branding/` e informe o caminho em `branding.tenant.logoUrl`. Sem logo, aparece um símbolo provisório.

## Integração com o backend

Login: `POST /api/auth/login` (`AuthProfController`), com `username` e `password` enviados como `application/x-www-form-urlencoded` no corpo da requisição.

| Resposta | O que a tela mostra |
|---|---|
| 200 + JWT | Entra e vai para `/inicio` |
| 401 | Usuário ou senha incorretos |
| 403 | Usuário inativo ou bloqueado |
| 500 / backend fora do ar | Servidor indisponível |

A leitura do contrato de login está em `src/app/core/auth/services/auth-api.adapter.ts`. O prefixo do backend e o caminho do login estão em `src/environments/environment.base.ts`.

Em produção, o servidor web precisa encaminhar `/backend/*` ao Spring Boot removendo o prefixo, ou então `baseUrl` deve receber a URL completa da API, o que exige CORS no backend.

### Pendências

- Confirmar os campos do `LoginResponseDTO`. Hoje o adaptador procura o token em `token` ou `accessToken`, e o usuário no corpo ou no `sub` do JWT.
- O backend não tem endpoint de usuário atual nem de logout. Por isso, recarregar a página exige novo login, e "Sair" apenas descarta o token.
- Definir o endereço da API em produção.

### Estratégia de sessão

- O JWT fica **somente em memória**, nunca no `localStorage`, e é enviado como `Authorization: Bearer` apenas para a própria API.
- A expiração do JWT (`exp`) é respeitada: ao expirar, ou se a API responder 401, o usuário volta ao login com o aviso "sessão expirada".
- Os guards só controlam a navegação. **Toda permissão precisa ser validada também no backend.**

### Quadro de avisos (`/avisos`)

Código em `features/avisos/`. Endpoints do `MuralController` (PR #8). Todo usuário logado lê.

- **Publicar:** quem tem a permissão `PUBLICAR_AVISOS` (criada automaticamente na subida do back) ou perfil ADMINISTRADOR. O autor edita e remove os próprios avisos.
- **Aviso:** título, texto (quebras de linha mantidas), prioridade (normal, importante, urgente), fixar no topo e data para sair do quadro.
- **Leitura:** "Novo" nos não lidos; "Ler mais" ou "Marcar como lido"; "Marcar todos como lidos". Quem pode editar vê quantas pessoas leram.
- **Visões:** No quadro, Não lidos, Encerrados (expirados); busca por título ou texto.
- **Sino no topo** com o número de não lidos (atualiza ao abrir e a cada 5 minutos) e resumo na tela Início.

### Minha agenda (`/agenda`)

Código em `features/agenda/`. Compromissos **privados**: o back só devolve os do usuário logado (de outro usuário responde 404).

- Calendário do mês (segunda a domingo) com os compromissos de cada dia e a lista do dia escolhido ao lado. Navegação por mês, "Hoje", setas do teclado; duplo clique cria no dia. No celular, a grade mostra pontos e a lista fica abaixo.
- Compromisso: título, data, início/término ou dia inteiro (pode ocupar vários dias), local, observações, cor e lembrete.
- Próximos compromissos na tela Início.
- Estado na URL (`?mes=AAAA-MM&dia=AAAA-MM-DD`).

### Saúde (`/saude`)

Código em `features/saude/`. Endpoints do `SaudeAdminController` (PR #8). Permissões (criadas na subida do back): `SAUDE_MARCACAO` (central e recepção), `SAUDE_PRONTUARIO` (dados clínicos), `SAUDE_GERENCIAR` (agendas, serviços e profissionais).

- **Quem pode ser atendido:** associado ativo (titular) ou dependente ativo de associado ativo. Sem direito → a marcação é recusada com o motivo.
- **Agenda por dia:** cada profissional/serviço/dia tem N vagas; a hora é opcional (em branco = ordem de chegada). A ocupação conta os agendamentos não cancelados, e o back trava o dia na marcação (dois atendentes não pegam a última vaga). Não deixa marcar o mesmo serviço duas vezes no mesmo dia para o paciente.
- **Situações:** agendado → chegou → atendido; faltou; cancelado (libera a vaga).
- **Painel:** hoje (aguardando, na recepção, atendidos, faltas), próximos 7 dias, vagas livres, taxa de faltas e ocupação por serviço.
- **Central de marcação:** busca o paciente (mostra direito, telefones e próximos agendamentos com remarcar/cancelar), escolhe consulta ou exame, profissional (ou qualquer um) e um dia com vaga; confirma com hora opcional, telefone e observação; comprovante para imprimir com as orientações de preparo.
- **Agenda do dia:** por data, serviço, profissional, situação e busca; chegada, falta, remarcar, cancelar e abrir o atendimento.
- **Pacientes / ficha:** dados, direito, titular, alergias em destaque, contagem de atendimentos/faltas, histórico de agendamentos e a aba **Prontuário** (só com `SAUDE_PRONTUARIO`): anamnese (doença atual, hábitos, alergias, comorbidades, medicamentos, antecedentes familiares), sinais vitais com IMC, evolução dos atendimentos e resultados/laudos.
- **Atendimento:** registro clínico (queixa, sinais vitais, evolução, diagnóstico, CID-10, conduta, observação) e anexos (PDF, imagem, Word até 10 MB).
- **Agendas:** calendário do mês para liberar dias (clique no dia ou em "todas as terças"), com vagas por dia; ajustar vagas (não abaixo do ocupado) e bloquear dia (só sem agendamentos).
- **Serviços e profissionais:** especialidades e exames com orientações ao paciente; vincular funcionários ativos aos serviços que atendem.

### Diretoria (`/diretoria`)

Código em `features/diretoria/`. Endpoints do `DiretoriaController` (PR #8). Permissões: `DIRETORIA_LISTAR` (ver), `DIRETORIA_NOMEAR` (nomear, pastas e gestões), `DIRETORIA_EXONERAR`.

- **Regras (o back confere):** só associado **ativo** pode ser diretor, presidente ou vice; uma pasta tem no máximo um diretor em exercício; um associado ocupa uma pasta por vez.
- **Composição:** cada pasta ativa com quem ocupa (foto, nomeação, tempo no cargo, portaria) ou vaga. Nomear (busca só associados ativos; quem já é diretor aparece bloqueado) e exonerar (data e ato; o acesso ao sistema é desligado só se a pessoa não tiver outro vínculo). Destaca diretor cujo associado deixou de estar ativo.
- **Pastas:** cadastrar, editar (nome, descrição, remuneração, ordem), desativar/reativar; excluir só pasta que nunca teve diretor.
- **Diretores:** histórico com filtros (situação, pasta, gestão, busca) e correção de data/portaria/gestão da nomeação.
- **Gestões:** mandatos com presidente e vice; definir a gestão atual (a mesma dos dados da empresa).

### Administração › Dados da empresa (`/administracao/empresa`)

Código em `features/empresa/`. Endpoints do `EmpresaDadosController` (PR #8), permissão `DADOS_EMPRESA`. Usa a empresa 3, a mesma que relatórios, e-mails e remessa já usam no back.

- **Identificação:** nome, sigla (até 20 caracteres, vai na remessa bancária), CNPJ com dígito verificador, fundação, telefone, e-mail e site.
- **Imagens:** logo (e-mails) e cabeçalho dos relatórios em PDF. PNG ou JPEG até 1 MB; o back confere pelos bytes e guarda como data URL (formato que os relatórios e e-mails já leem).
- **Sedes:** cadastrar, editar, tornar principal e remover (a principal não pode ser removida).
- **Termos de adesão e desligamento:** HTML simples impresso nos requerimentos; editor com negrito, itálico, sublinhado, parágrafo, quebra e lista, com pré-visualização.
- **Gestão atual:** só leitura (definida no módulo da diretoria).

### Administração › Usuários e permissões (`/administracao/usuarios`)

Código em `features/usuarios/`. Endpoints do `UsuarioSistemaController` (PR #8), permissão `CREDENCIAL_SISTEMA`.

- **Quem pode ter acesso:** só funcionários ativos e associados que são diretores ativos. O usuário é sempre o **CPF** (o login aceita com ou sem pontuação).
- **Lista:** resumo por situação (ativos, aguardando 1º acesso, bloqueados, desligados), filtro por vínculo, busca por nome/CPF, perfil e último acesso.
- **Novo usuário (`/novo`):** escolhe a pessoa entre os elegíveis sem acesso, o perfil e as permissões. O sistema gera uma senha provisória de 10 caracteres, mostrada **uma única vez** (com botão de copiar e, se houver e-mail, envio opcional por e-mail). Nada da senha fica guardado no front.
- **Ficha do usuário (`/:id`):** dados, últimos acessos (entrada, saída, navegador, IP), permissões agrupadas por módulo e ações:
  - editar perfil/permissões (`app-permissoes-editor`: perfil pronto marca as permissões dele; mexer nas caixas vira PERSONALIZADO, a não ser que as marcadas sejam exatamente as de um perfil);
  - redefinir senha (nova senha provisória, troca obrigatória no próximo acesso);
  - bloquear/desbloquear, desligar/reativar (com confirmação).
- **Regras do backend:** ninguém altera o próprio usuário nem o proprietário; só ADMINISTRADOR concede ADMINISTRADOR; quem concede só pode dar permissões que tem; bloqueado/desligado perde o acesso na hora.

### Troca de senha (`/trocar-senha`)

- Com senha provisória (`primeiroLogin` no login), o `authGuard` leva para esta tela antes de qualquer outra.
- Também acessível pelo menu do usuário ("Alterar minha senha").
- Regras (iguais às do backend): mínimo de 8 caracteres, letras e números, sem espaços, sem o CPF e diferente da atual. `POST usuarios/minha-senha`.

### Jurídico › Painel (`/juridico/painel`)

Código em `features/juridico/painel/`. Endpoints do `JuridicoDashboardController` (PR #8), permissão `DASHBOARD_JURIDICO`.

- `GET juridico/dashboard?meses=6|12|24` e `GET juridico/dashboard/ranking?mes=AAAA-MM`.
- **Indicadores:** processos (ativos e cadastrados no mês), atendimentos agendados (hoje e sem baixa), atendidos no mês com variação sobre o mês anterior, advogados ativos (e processos ativos sem responsável), audiências em 30 dias e processos parados.
  - Processo *ativo*: situação que não indica encerramento (arquivado, baixado, encerrado, extinto, transitado, finalizado, concluído).
  - *Parado*: ativo sem movimentação há mais de 180 dias (sem movimentação registrada, conta a data de cadastro).
- **Gráficos mensais** (`components/colunas-mensais.ts`, com dica, legenda e "Ver tabela"): processos cadastrados por mês (data de registro; sem ela, a de cadastro) e atendimentos por mês (atendidos, não compareceu, agendados).
- **Ranking de atendimentos** (`components/ranking-atendimentos.ts`): realizados por colaborador no mês escolhido, com ▲▼ sobre o mês anterior. Um atendimento conta para cada colaborador que participou.
- **Advogados:** processos ativos (link para a lista filtrada pelo responsável), total, atendidos no mês, agendados e próxima audiência.
- **Próximas audiências** (30 dias, as 10 primeiras) e distribuições: processos por situação e por área; atendimentos realizados por tipo e por área no período.
- **Testes:** `painel-juridico-api.spec.ts`.

### Finanças da empresa (`/financas`)

Gestão financeira da própria empresa, integrada ao módulo Financeiro dos associados
(`FinancasController`, PR #8 do back-novo). Permissões: `FINANCAS_VER` (painel, listas, fluxo,
resultado, exportar), `FINANCAS_LANCAR` (lançar, editar, baixar, estornar, cancelar) e
`FINANCAS_CONFIGURAR` (contas e categorias). Elas são criadas no banco ao subir o back; precisam
ser atribuídas aos usuários em Usuários e permissões.

- **Painel** (`/financas`): saldo por conta, a pagar (hoje/7 dias/atrasado), entradas do mês
  (associados + outras receitas), resultado do mês, próximos vencimentos, atrasados, despesas
  por categoria e receitas × despesas dos últimos 12 meses.
- **Contas a pagar e receber** (`/financas/lancamentos`): despesas, receitas e transferências;
  avulso, **parcelado** (divide o valor; centavos na última) ou **mensal** (repete o valor),
  2 a 120 vezes. Baixa com data, valor efetivo (juros/desconto), conta e forma; estorno;
  edição de uma parcela ou "esta e as seguintes em aberto"; cancelamento com motivo (nada é
  apagado). Filtros na URL e exportação PDF/Excel/CSV com ID único no log.
- **Fluxo de caixa** (`/financas/fluxo`): por mês ou por dia, realizado e projetado. Projeção =
  contas em aberto pelo vencimento (atrasadas no período de hoje) + mensalidades: no mês atual,
  os débitos `EM TRANSAÇÃO ATUAL` ainda não pagos; nos seguintes, a média recebida nos 3 últimos
  meses completos. Avisa o primeiro mês com saldo projetado negativo.
- **Resultado (DRE)** (`/financas/resultado`): categoria × mês, regime de caixa ou competência,
  com a linha das mensalidades e débitos dos associados.
- **Cadastros** (`/financas/cadastros`): contas (saldo inicial na data; **uma** conta marcada
  "recebe as mensalidades"), plano de contas com subcategorias (um plano padrão é criado se a
  tabela estiver vazia) e fornecedores. Centro de custo = departamentos já cadastrados.

- **Folha de pagamento** (`/financas/folha`, permissão `FINANCAS_FOLHA`): a competência abre com os
  colaboradores ativos (sem terceirizados) e o **salário do cadastro de Colaboradores**; lançam-se à mão
  proventos (gratificação, hora extra, comissão…) e descontos (adiantamento, faltas, INSS…) por rubrica,
  com opção de repetir os do mês anterior. Não há cálculo automático de INSS/IRRF/FGTS. **Fechar** gera
  uma conta a pagar por colaborador (líquido; centro de custo = departamento) e uma por rubrica "a
  recolher" (vence dia 20 do mês seguinte); **reabrir** cancela essas contas se nenhuma foi paga. Essas
  contas não se editam pela tela de lançamentos (só baixa/estorno).
- **Projeção da folha:** o fluxo de caixa prevê a folha de cada mês no dia 5 do mês seguinte — pelo
  líquido da folha aberta ou, sem folha, pela soma dos salários dos ativos. Só aparece sem filtro de conta.
- **Extratos bancários** (`/financas/extratos`): importa OFX (recomendado) ou CSV (colunas detectadas pelo
  cabeçalho; formatos brasileiros) para uma conta, sem repetir linhas já importadas; compara o saldo do
  OFX com o do sistema. Cada linha pendente mostra lançamentos de mesmo valor e data próxima para
  **conciliar** (baixa o lançamento se estava em aberto), ou pode virar um **lançamento novo** já pago,
  ser **ignorada** (ex.: repasse das mensalidades, que já entram pelo Financeiro) ou **desfeita**. As
  linhas do extrato não mexem no saldo.

**Integração com os associados:** as receitas dos associados não são lançadas à mão. Os débitos
pagos no Financeiro (`status PAGO`, data = pagamento do débito ou do registro de pagamento) entram
sozinhos, só leitura, no saldo e no fluxo da conta marcada "recebe as mensalidades". Sem conta
marcada, eles aparecem no painel e no resultado, mas não no saldo.

### Carteirinha (aba "Carteira" da ficha do associado ou dependente)

Aba "Carteira" na ficha (`CarteirinhaController`, PR #8 do back-novo):
- **Situação:** liberada ou bloqueada pela regra status + restrição. O dependente precisa estar ativo
  e o **titular sem restrição**; se o titular tem restrição, a do dependente fica bloqueada pelo mesmo
  motivo. Etapa: a imprimir → a entregar → entregue; pendências do cadastro (sem foto, sem matrícula).
- **Prévia** dos dados que vão na carteira (nome, CPF, tipo, nº de registro e QR do validador).
- **Gerar PDF** (permissão `CARTEIRINHA_EMITIR`): modelo oficial da carteira
  (`reports/carteira/individual.jasper`, frente e verso numa folha A4) e ID único registrado no log.
  No titular, opção de gerar junto as dos dependentes liberados (uma folha por pessoa). Bloqueada →
  o servidor recusa com o motivo.
- **Marcar impressa / entregue** e **nova via** (volta para "a imprimir"); fica no histórico da pessoa.

## Implantação por empresa (sem recompilar)

A mesma build atende qualquer empresa. Ao abrir, antes do Angular iniciar (`core/config/configuracao-inicial.ts`):
1. lê `config.json` (`{ "apiUrl": "..." }`; vazio = `/backend`). No Docker ele é gerado da variável `API_URL`;
2. busca `GET /sistema/marca` (nome, logo, "Associado"/"Afiliado") e `GET /sistema/situacao`.

**Situação definida pela plataforma** (`core/sistema/situacao-sistema.ts`):
- `SOMENTE_LEITURA`: faixa "Somente consulta" no topo; gravações recusadas pelo servidor (423) mostram a mensagem;
- `BLOQUEADA`: todas as telas, inclusive o login, levam a `/indisponivel`, com botão "Tentar de novo".

**Docker:** `docker build -t eixo-gestao-front:<versao> .` → nginx servindo a SPA. Variáveis:
`API_URL` (padrão `/backend`: o nginx repassa para `API_UPSTREAM`, padrão `http://api:8081`, sem CORS).
O `docker-compose.yml` por empresa está no `back-novo` (veja `docs/IMPLANTACAO.md` lá).

## Regra: situação do associado (status + restrição)

Sempre que o sistema mostra ou filtra a situação de um associado, ela é **status + restrição**:
sem restrição, o associado está **ATIVO**; com restrição, a própria restrição diz o motivo
(`AGUARDANDO ADESÃO`, `AGUARDANDO DESLIGAMENTO`, `DESLIGADO`, `ADESÃO INDEFERIDO`, `TITULAR DESLIGADO`…).
Textos como `NÃO`, `SEM` ou vazio contam como sem restrição.

- Front: `shared/utils/situacao-associado.ts` (`situacaoAssociado`, `associadoAtivo`, `tomSituacao`).
- Back: `util/SituacaoAssociado.java` (`de`, `ativo` e as expressões JPQL `SITUACAO_A` / `ATIVO_A`).
- Aplicado em: lista e ficha de associados/dependentes, financeiro (lista, filtro e ficha), relatório de associados
  (filtro, agrupamento, coluna e contagem por situação), diretoria (só associado sem restrição pode ser nomeado),
  convênios (aderentes e associados ativos), saúde (titular ativo) e colaboradores (vínculo de associado).

### Relatórios › Jurídicos (`/relatorios/juridico`)

Permissão `RELATORIO_JURIDICO` (criada na subida do back; marque no usuário). Mesmo funcionamento dos financeiros: tipo → filtros → prévia com totais → **PDF** (JasperReports, com logo, ID, gerado por, data/hora), **Excel** ou **CSV**; ID `REL-…` no log de relatórios.

| Tipo | Conteúdo | Filtros |
|---|---|---|
| Processos | número (CNJ), classe, assunto, área, situação, responsável, partes, cadastro, última movimentação, dias sem movimentação; totais de ativos/encerrados/parados | andamento (ativos, parados, encerrados), situação, área, responsável, cadastro, busca (número, classe, assunto, parte) |
| Carteira por advogado | por responsável: processos, ativos, parados, encerrados, movimentações em 30 dias, audiências nos próximos 30 | situação, área, responsável |
| Movimentações | data, processo, responsável, movimentação, resumo | período (padrão: últimos 30 dias), responsável, área, situação, número |
| Audiências | data, processo, tipo, situação, responsável, área, partes | período (padrão: próximos 30 dias), responsável, área, número |
| Atendimentos | data, hora, atendido(s), tipo, área, assunto, modalidade, situação, atendido por | período (padrão: mês atual), situação, colaborador, tipo, área de atuação |
| Atendimentos por colaborador | atendidos, não compareceu, agendados, total, % comparecimento | período, colaborador, tipo, área de atuação |
| Atendimentos por tipo e área | por tipo e área: atendidos, não compareceu, agendados, total | período, tipo, área de atuação, colaborador |

Encerrado/parado seguem o painel jurídico (parado = ativo sem movimentação há mais de 180 dias, contando do cadastro quando não há movimentação).

### Relatórios › Financeiros (`/relatorios/financeiro`)

Permissão `RELATORIO_FINANCEIRO` (criada na subida do back; marque no usuário). Escolha o tipo, ajuste os filtros, veja a prévia paginada com totais e gere **PDF** (JasperReports: logo, ID único, gerado por, data/hora, filtros, totais e página X de Y), **Excel** ou **CSV**. Todo arquivo recebe um ID `REL-…` e fica no log de relatórios. Estado na URL (`?tipo=…&filtros`).

| Tipo | Conteúdo | Filtros |
|---|---|---|
| Débitos do lançamento | débito a débito: associado, forma, origem, valor, situação, pago em | lançamento*, situação, convênio, forma do associado, busca |
| Resumo dos lançamentos | um lançamento por linha: total, pago, a receber, atrasado, anistiado, % recebido | ano |
| Arrecadação por convênio | por convênio/plano/acordo/mensalidade: débitos, total, pago, pendente, % | lançamento, período (geração), convênio |
| Aderentes de convênio | convênio, associado, situação, adesão, exclusão, valor; valor mensal dos fixos | convênio, adesões ativas/encerradas, situação do associado, busca |
| Extrato do associado | débitos com lançamento, origem, valor, situação, pagamento; crédito disponível | associado*, período (geração), situação |
| Inadimplentes | por associado: telefone, situação, qtd e valor em atraso, débito mais antigo | convênio, forma, situação do associado, mínimo de débitos, busca |
| Recebimentos | pagamentos com origem, lançamento, forma e valor; total por forma | período de pagamento (padrão: mês atual), forma do pagamento, convênio, busca |
| Créditos de associados | associados com crédito e o valor | situação do associado, forma, busca |

Situações dos débitos iguais às da tela de lançamentos (a receber = EM TRANSAÇÃO ATUAL; atrasado = EM ABERTO e NÃO DEBITADO; anistiado/renegociado); os totais não somam cancelados. Limites: PDF 20.000 linhas, Excel 65.000, CSV 100.000.

### Relatórios › Associados por filtros (`/relatorios/associados`)

Permissão `RELATORIO_ASSOCIADOS` (criada na subida do back; marque no usuário).

- **Filtros combináveis** (listas aceitam vários valores): nome/matrícula/CPF, situação, vínculo, instituição (filtrada pelos vínculos), unidade (filtrada pelas instituições), graduação, quadro, tipo de sócio, forma de pagamento, empresa conveniada, convênio ativo, sexo, estado civil, idade mínima/máxima, aniversariantes do mês, com/sem dependentes, com/sem restrição, UF, cidade, bairro, período de adesão e de desligamento.
- **Resultado:** total, contagem por situação, gráfico por um agrupamento à escolha (vínculo, unidade, faixa etária, ano de adesão, cidade…), lista paginada com ordenação e colunas escolhidas (lembradas neste navegador).
- **Exportação** (sempre com as colunas escolhidas): **PDF** gerado pelo JasperReports no servidor (até 20.000 linhas, abre em outra aba) com logo e dados da empresa, título, **ID único do relatório**, filtros aplicados, contagem por situação, rodapé com **gerado por, data e hora, ID** e página X de Y; **Excel** (.xls, até 65.000) e **CSV** (até 50.000). Todo arquivo recebe um ID `REL-aaaaMMddHHmmss-XXXXXX`, que vem no cabeçalho `X-Id-Relatorio`, aparece na tela e no nome do arquivo, e fica registrado no log de relatórios.
- Os filtros ficam na URL: dá para recarregar, voltar e compartilhar o relatório.
- **Endpoints:** `GET relatorios/associados/opcoes`, `GET relatorios/associados?{filtros}&pagina=&tamanho=&ordenar=&agrupar=`, `GET relatorios/associados/exportar?{filtros}&formato=csv|xls&colunas=…`, `GET relatorios/associados/pdf?{filtros}&colunas=…`.

### Jurídico › Meu painel (`/juridico/meu-painel`)

Painel do advogado logado (`GET juridico/meu-painel?meses=`). Advogado = colaborador ATIVO com cargo de advogado(a) ligado ao usuário; para outros usuários a tela explica que o painel é para advogados (o back responde 404).

- **Indicadores:** processos sob responsabilidade (ativos/total/novos no mês), parados (> 180 dias sem movimentação), movimentações em 30 dias, audiências em 30 dias, atendimentos de hoje, agendados (e sem baixa), atendidos no mês com variação e posição no ranking do mês.
- **O dia:** atendimentos de hoje com situação e botão **Registrar** (abre o registro do atendimento agendado) e próximos atendimentos (14 dias).
- **Processos:** últimas movimentações, próximas audiências, processos com movimento recente, processos que precisam de atenção (parados), por situação e por área. Links levam ao processo, à lista filtrada pelo responsável e à agenda filtrada pelo colaborador.
- **Evolução:** atendimentos (atendidos/não compareceu), processos novos ou movimentações por mês, em 6, 12 ou 24 meses.
- **Gestão:** no Painel jurídico, o nome de cada advogado abre `/juridico/advogados/:id/painel` (`GET juridico/advogados/{id}/painel`, permissão DASHBOARD_JURIDICO).
- "Processos novos" usa o mês de cadastro dos processos que hoje estão com o advogado (não há histórico de transferência de responsável).

### Jurídico › Pessoas (`/juridico/pessoas`)

Código em `features/juridico/pessoas/`. Endpoints do `JuridicoPessoaController` (PR #8), permissão `LISTAR_PESSOAS_JURIDICO`.

- **Lista (`/juridico/pessoas?busca=&situacao=`):** busca por nome, CPF ou matrícula; filtro Todas / Com histórico jurídico / Com processo / Com atendimento; quantidade de processos e atendimentos e data do último atendimento.
- **Ficha jurídica (`/juridico/pessoas/:id`):**
  - Resumo: processos (ativos), atendimentos realizados (último, não compareceu), agendados (próximo), próxima audiência e arquivos; dados para contato e para a procuração.
  - Aba Processos: em que a pessoa é parte (vinculada ao cadastro ou com o mesmo CPF), como parte, responsável, última movimentação, próxima audiência e situação.
  - Aba Atendimentos: histórico com registro (fatos, análise, orientação), anexos do atendimento, realizar o agendado e link para a agenda do dia.
  - Aba Arquivos: arquivos do jurídico da pessoa (inclui anexos de atendimentos ligados a ela); anexar com descrição, abrir e remover.
  - **Gerar procuração** (`GET juridico/report/procuracao/{id}`): avisa antes quando faltam CPF, RG, estado civil ou endereço no cadastro.
  - Atalhos: registrar atendimento, agendar e novo processo já com a pessoa preenchida (vai pelo `state` da navegação), e cadastro completo.
- **Testes:** `pessoas-juridico-api.spec.ts`.

### Jurídico › Processos (`/juridico/processos`)

Código em `features/juridico/processos/`. Endpoints do `ProcessoJuridicoController` (PR #8), com respostas leves. As rotas antigas do `JuridicoController` continuam funcionando.

- **Lista:**
  - Chips por status com contagem.
  - Busca por número (com ou sem pontuação), descrição, assunto ou parte (nome/CPF).
  - Filtro por advogado responsável.
  - Marca "Parado" quando um processo em andamento está há mais de 180 dias sem movimentação.
- **Detalhe (`/juridico/processos/:id`):**
  - Dados do processo, partes (com link para o cadastro quando a parte é uma pessoa do sistema), audiências (a próxima fica em destaque) e linha do tempo das movimentações.
  - **Interpretação do advogado** em cada movimentação (`juridico/editar/movimentacao/{id}`).
  - **Atualizar do tribunal:** usa o serviço de consulta já existente e informa quantas movimentações e audiências novas entraram, ou avisa se o serviço não respondeu.
- **Novo/editar (`/novo`, `/:id/editar`):**
  - Número CNJ com máscara e conferência do dígito verificador (módulo 97); o número não muda na edição.
  - Status, data de distribuição, responsável (advogados), área, classe, assunto, foro, vara, juiz, valor da ação e observação.
  - Partes com tipo, busca de pessoa cadastrada (nome/CPF) ou preenchimento manual. O backend sincroniza as partes: atualiza, cria e remove.
  - Textos em maiúsculas.
- **Transferir responsável:** `POST juridico/processos/transferir-responsavel`, com a permissão `PROCESSO_EDITAR`.
  - Na lista, transfere todos os processos de um advogado para outro. "De" já vem preenchido com o filtro de responsável, e a tela mostra quantos processos serão transferidos.
  - No detalhe, transfere só aquele processo.
  - Substitui o antigo `GET juridico/processos/transferencia/{a}/{b}`.
- **Permissões:** `PROCESSO_NOVO_JURIDICO` para criar e `PROCESSO_EDITAR` para editar.
- **Testes:** `processos-api.spec.ts`.

### Jurídico › Atendimentos (`/juridico/atendimentos`)

Código em `features/juridico/atendimentos/`. Endpoints do `AtendimentoJuridicoController` (PR #8).

- **Agenda (`/juridico/atendimentos?data=AAAA-MM-DD&colaborador=ID`):**
  - Faixa da semana (segunda a domingo) com a quantidade de atendimentos por dia (`GET juridico/atendimentos/dias`), semana anterior/próxima, botão "Hoje" e seletor de data.
  - Lista do dia (`GET juridico/atendimentos?de=&ate=&idColaborador=`), pela data efetiva: a do atendimento realizado ou, se ainda não houve, a agendada.
  - Situação: Agendado, Atrasado (agendado com horário já passado), Atendido e Não compareceu.
  - Ações no agendado: **Realizar** (abre o formulário já preenchido), **Reagendar** (`POST /{id}/reagendar`, data futura) e **Não compareceu** (`POST /{id}/nao-atendido`, motivo obrigatório).
  - No atendido: **Ver registro** (`GET /{id}`) com fatos, análise jurídica e orientação.
- **Formulário (`/juridico/atendimentos/novo?modo=agendar`, `/juridico/atendimentos/:id/realizar`):**
  - "Já realizado" (`POST juridico/atendimentos`): a data não pode estar mais de 5 minutos no futuro.
  - "Agendar" (`POST juridico/atendimentos/agendar`): a data precisa ser futura; não pede o relato. Os colaboradores marcados são notificados.
  - Realizar (`POST /{id}/realizar`): só para atendimentos ainda AGENDADOS.
  - Tipo, área e ao menos uma pessoa são obrigatórios. A pessoa pode vir do cadastro (busca por nome/CPF) ou ser digitada (nome, CPF, telefone).
  - O departamento (JURÍDICO) e o usuário logado são gravados pelo backend.
- **Anexos** (tabela `arquivos_pessoas`, ligada ao atendimento por `atendimento_id`):
  - Geral (do atendimento) ou de uma pessoa atendida cadastrada (`pessoa_atendimento_id` + `pessoa_id`); o da pessoa aparece também na aba Arquivos dela.
  - `POST juridico/atendimentos/{id}/anexos` (multipart: `arquivo`, `idPessoa` opcional), um arquivo por requisição; `GET`/`DELETE juridico/atendimentos/{id}/anexos/{idArquivo}`. A lista vem em `GET {id}` → `anexos`; a agenda mostra `qtdAnexos`.
  - PDF, PNG, JPG, DOC ou DOCX, até 10 MB cada (conferido no front e no back).
  - No formulário, os arquivos escolhidos são enviados depois de salvar; se algum falhar, o atendimento fica salvo e o aviso diz qual faltou.
  - Na agenda: "Ver registro" (atendido) e "Anexos" (agendado) abrem, enviam e removem anexos na hora.
  - Ao realizar um agendado, os anexos ligados às pessoas continuam ligados a elas.
- **Permissões:** `ATENDIMENTO_LISTAR_JURIDICO`, `ATENDIMENTO_NOVO_JURIDICO` (registrar/realizar) e `ATENDIMENTO_AGENDAR_JURIDICO` (agendar, reagendar, não compareceu).
- **Testes:** `atendimentos-api.spec.ts` (inclui anexos) e `atendimento-form.model.spec.ts`.

### Colaboradores (`/colaboradores`)

Funcionários da entidade. Permissões: `FUNCIONÁRIO_LISTAR` (ver) e `FUNCIONÁRIO_CRIAR` (cadastrar, editar, desligar, cargos/departamentos).

- **Lista**: resumo (ativos, desligados, terceirizados, ativos sem usuário), filtros por status (padrão ATIVO), departamento, cargo e busca por nome/CPF, paginada.
- **Novo** (`/colaboradores/novo`): começa pelo CPF (`GET colaboradores/verificar`). Se a pessoa já existe (associado, dependente, ex-colaborador), os dados são reaproveitados e atualizados; uma pessoa só pode ter um vínculo de colaborador ATIVO. Terceirizada é obrigatória quando o tipo de contratação é terceirizado; PIS é validado pelo dígito.
- **Ficha** (`/colaboradores/:id`): dados funcionais, tempo de casa, acesso ao sistema, outros vínculos (associado, dependente, diretoria), dados pessoais e bancários (mascarados, com "Mostrar").
- **Desligar**: data e motivo; avisa sobre agendamentos de saúde e dias de agenda futuros. O usuário só é desativado se a pessoa não tiver outro vínculo ativo nem cargo na diretoria. **Reativar** desfaz.
- **Cargos e departamentos** (`/colaboradores/cargos`): criar e renomear (JURÍDICO e SAÚDE não podem ser renomeados).
- `/pessoas/novo/funcionario` redireciona para `/colaboradores/novo`.

### Painel financeiro (`/financeiro/painel`)

Código em `features/financeiro/dashboard/`. Endpoint `GET financeiro/dashboard?lancamentos=6|12|24` (`FinanceiroDashboardController`, PR #8).

- **Previsto para o próximo lançamento:** é o número principal. Soma os convênios ativos de associados ativos, as parcelas de acordos ativos e os planos de saúde (valor da faixa etária pela idade de hoje), com a mesma regra do `criarNovoLancamento`. Se houver um lançamento mensal aberto, mostra também o valor dele.
- **Indicadores:**
  - Total em débito (`EM ABERTO` + `NÃO DEBITADO`), com link para a lista filtrada.
  - Associados com débito e percentual dos ativos.
  - Recebido no mês.
- **Comparativo dos lançamentos:** colunas empilhadas por lançamento mensal, separadas em pago, em aberto, anistiado/renegociado e mês em andamento. Tem dica por coluna (mouse e teclado), legenda e "Ver tabela" com o % pago.
- **Listas:**
  - **Débitos por convênio:** planos de saúde aparecem como "PLANO DE SAÚDE · nome" e as parcelas de acordo têm linha própria.
  - **Idade dos débitos:** até 30, 60, 90, 180 dias e mais de 180.
  - **Planos de saúde:** vidas, previsto no mês e débito.
  - **Recebido no mês por forma de pagamento.**
  - **Previsto por convênio.**
  - **Os 10 maiores débitos:** cada nome abre a ficha financeira.
- **Gráficos:** as barras e as cores das séries (`--viz-serie-1..4`, validadas para daltonismo) ficam em `shared/components/charts/`.
- **Testes:** `dashboard-api.spec.ts`.

### Financeiro › Lançamentos (`/financeiro/lancamentos`)

Código em `features/financeiro/lancamentos/`. Endpoints do `LancamentoAdminController` (PR #8), permissão `FINANCEIRO_LANCAMENTOS` (criada na subida do back).

- **Ciclo:** gerar (débitos do mês ficam *a receber*) → remessa do débito em conta → baixas → fechar (o que não foi pago vira *atrasado* e o crédito dos associados é abatido, dos débitos mais antigos para os mais novos). Só um lançamento aberto por vez (409).
- **Lista:** o lançamento aberto em destaque; tabela paginada com total, pago, a receber, atrasado e % recebido; filtros de situação e ano.
- **Novo:** prévia do que será cobrado (convênios ativos/fixos/com valor, parcelas de acordo, planos pela faixa etária) e do destino das pendências (relançadas, não debitadas, continuam em aberto). Pede confirmação extra se já houve lançamento no mês.
- **Ficha:** valores com barra de recebimento, composição por item, pendências relançadas, débito em conta (gerar remessa Caixa SIACC 150 com data do débito; baixar arquivos já gerados) e débitos paginados por situação, com busca e link para a ficha financeira do associado.
- Situações: *a receber* = EM TRANSAÇÃO ATUAL; *atrasado* = EM ABERTO + NÃO DEBITADO; cancelados ficam fora do total.

### Financeiro › Convênios (`/financeiro/convenios`)

Código em `features/financeiro/convenios/`. Endpoints do `ConvenioAdminController` (PR #8), permissão `FINANCEIRO_CONVENIOS`.

- **Classes:** *nativo* = obrigatório (sempre fixo, entra sozinho na adesão de todo associado do público); *fixo* = cobrado todo mês de quem aderiu; *avulso* = sem cobrança mensal. Nativo e fixo exigem valor maior que zero (front e back validam).
- **Associados antigos:** só para nativo e só na criação — cria a adesão para quem já é associado (ativo ou em adesão) do público. Depois, a ficha mostra quantos ainda estão sem o obrigatório e oferece **Aplicar a esses associados**.
- **Lista:** totais, filtro por classe e situação (padrão: ativos), busca por nome/fantasia/documento.
- **Ficha:** dados, cobrança mensal prevista, valor a receber (em aberto + não debitado), débitos por situação, últimos lançamentos e aderentes (ativas/encerradas, busca). Ações: editar, desativar (com opção de encerrar as adesões), reativar.
- **Formulário:** CPF ou CNPJ com dígito verificador (duplicado entre convênios ativos → 409), público (vazio = todos os vínculos), endereço opcional, texto em maiúsculas.
- No back, o lançamento mensal passou a cobrar só convênio **ativo, fixo e com valor**, e o cadastro de associado inclui os nativos ativos do vínculo.

### Financeiro › Associados (`/financeiro/associados`)

Código em `features/financeiro/associados/`. Usa o `FinanceiroAssociadoController`, novo no PR #8 do `back-novo`.

- **Lista:** todos os associados com débitos pendentes e crédito. Pesquisa por nome ou CPF, filtros "Com débito", "Com crédito" e status, paginação no servidor. No topo ficam os totais de débitos pendentes e de créditos.
- **Ficha (`/financeiro/associados/:idAssociado`):**
  - **Débitos:** os pendentes (`EM ABERTO` e `NÃO DEBITADO`). Dá para **pagar** (forma de pagamento já vem com a do associado; observação opcional) e **anistiar** (motivo obrigatório, em maiúsculas), um por vez ou vários marcados. Depois do pagamento, a janela oferece o **recibo** em PDF de cada débito pago.
  - **Lançamento do mês:** o que está `EM TRANSAÇÃO ATUAL` e vira débito ao fechar o mês.
  - **Extrato:** filtro por período e situação, paginação, recibo dos pagos e **Imprimir extrato** (PDF do relatório `extrato_associado.jasper`).
  - **Convênios ativos** (total mensal dos fixos) e **acordos** (somente leitura).
  - **Crédito:** adicionar ou zerar. O crédito é abatido pelo fechamento do mês.
- **Permissões:** pagar exige `FINANCEIRO_BAIXAR_DEBITO`; anistiar exige `FINANCEIRO_ANISTIAR_DEBITO` (403 mostra mensagem).
- **Erros:** 400 e 404 mostram o texto do servidor.
- **Testes:** `financeiro-api.spec.ts`.

### Painel (`/painel`)

Indicadores dos associados, no menu logo abaixo de Início (e atalho na tela Início). Código em `features/painel/`. Endpoints do `DashboardController` (permissão `DASHBOARD_AFILIADO`), novos no PR #8 do `back-novo`:

- **`GET dashboard/associados/resumo?meses=6|12|24`:**
  - **Situação:** cada associado conta em uma situação só, e a soma dá o total. Aguardando deferimento é a restrição `AGUARDANDO ...`; desligado é status ou restrição `DESLIGADO`; ativo é status `ATIVO`; o resto conta como inativo (ex.: `ADESÃO INDEFERIDO`).
  - **Situação por vínculo:** tabela com ativos, inativos, desligados e aguardando para cada tipo de vínculo, com linha de total.
  - **Distribuições (só ativos):** por tipo de sócio, e **militares por unidade** e **por instituição** (só vínculo MILITAR). As 9 maiores aparecem; o resto vira "Outras".
  - **Evolução mensal:** primeiras adesões (sem pendentes ou indeferidas) e desligamentos efetivados. Gráfico de linhas com um eixo só, dica no mouse e nas setas do teclado, e botão "Ver tabela" com o saldo.
- **`GET dashboard/associados/aniversariantes?mes=1..12`:** associados ativos do mês, com idade que completam, vínculo e unidade (militar) ou instituição. Os de hoje ficam destacados; dá para navegar entre os meses.
- **Cores:** azul da marca e laranja, validadas para daltonismo. O texto nunca usa a cor da série.
- **Testes:** `painel-api.spec.ts`.

### Associados e dependentes (`/pessoas`)

Só associados e dependentes; funcionários ficam em **Colaboradores** (`/colaboradores`). A URL continua `/pessoas` para não quebrar links.

- **Endpoint:** `GET /pessoas/membros?filtro=&vinculo=&page=&size=` (`Page<PessoaDTO>`). Entra quem tem registro em `associados` ou em `dependentes_pessoas`, independentemente do tipo de pessoa; uma pessoa que é associado e colaborador aparece aqui e em Colaboradores.
- **Filtro:** Todos / Associados / Dependentes (`?vinculo=ASSOCIADO|DEPENDENTE`), junto com a pesquisa por nome ou CPF. A coluna "Vínculo" mostra o vínculo real (o nome segue `TERMOS`).
- **Tamanho:** 7 por página, também há 15, 30 e 50. Mudar pesquisa, vínculo ou tamanho volta para a primeira página.
- **Resposta:** aceita `PageImpl` serializado ou `PagedModel`. Fora desse formato, a tela mostra "formato inesperado".
- O botão **Novo** abre o cadastro de associado; funcionário é cadastrado em Colaboradores.
- `GET /pessoas/listar/filtradas/paginada` continua existindo e é usado na busca de pessoas do Jurídico.
- **Testes:** `pessoas-api.spec.ts` cobre os parâmetros, o vínculo e a leitura da resposta.

### Aguardando deferimento (`/pessoas/aguardando-deferimento`)

Pedidos de **adesão** (cadastro novo ou reativação, restrição `AGUARDANDO ADESÃO`) e de **desligamento** (`AGUARDANDO DESLIGAMENTO`) que precisam ser analisados. Código em `features/pessoas/deferimento/`.

- **Lista:** `GET associado/aguardando/resumo` (`AguardandoDeferimentoDTO`, leve, sem foto). O tipo do pedido sai da restrição; a data mostrada é `ultimaAdesao` (adesão) ou `dataDesligamento` (desligamento). Filtro Todos / Adesão / Desligamento com contagem e busca local por nome ou CPF.
- **Deferir:** `POST associado/deferir/{idAssociado}`, com o usuário logado tirado do token pelo backend (`AFILIADO_DEFERIR`). Adesão → associado e dependentes ATIVOS; desligamento → INATIVO / DESLIGADO.
- **Indeferir:** `PUT associado/indeferir/{idAssociado}?motivo=` com motivo obrigatório em maiúsculas (`AFILIADO_INDEFERIR`). Adesão → `ADESÃO INDEFERIDO`; desligamento → pedido cancelado, associado e dependentes voltam a ATIVO.
- **Erros:** 400 mostra o texto do backend (sem o prefixo "Erro:"), 403 avisa que falta permissão.
- **Detalhe:** com pedido pendente, Desligar e Reativar dão lugar a "Ver pedido" e aparece um alerta com link para esta tela.
- **Testes:** `deferimento-api.spec.ts`.

### Cadastro de membro (`/pessoas/novo/membro`)

O cadastro é feito em 8 etapas, com revisão antes de salvar. Os arquivos ficam em `src/app/features/pessoas/cadastro-membro/`:

- `data/cadastro-api.ts`: todos os endpoints e as pendências.
- `form/membro-form.ts`: o estado do formulário.
- `form/membro-payload.ts`: monta o JSON de `AssociadoNovoDTO`.
- `data/cadastro-erro.ts`: interpreta as respostas de erro do salvamento.

**Endpoints usados:** `GET /sexo/todos`, `/estado/civil/todos`, `/estados/todos`, `/bancos/todos`, `/tipo/pix`, `/formas/pagamentos`, `/listar/tipo/vinculo`, `/instituicao/listar/por/vinculo/{id}`, `POST /unidade/listar`, `GET /graduacao/listar`, `/listar/quadros`, `/tipo/socios/todos`, `/convenios/fixos/nao/nativos/ativos`, `/tipo/pessoas/listar` e `/empresa/conveniada/todas/paginada`. A busca do membro indicador reaproveita `/pessoas/listar/filtradas/paginada`.

**Salvar:** `POST /associado/salvar/novo` (permissão `AFILIADO_CRIAR`), com o `AssociadoNovoDTO` como JSON no corpo e o token no `Authorization`.

| Resposta | O que a tela mostra |
|---|---|
| 201 + Associado | Tela "Cadastro salvo com sucesso" |
| 400 ("Erro: Dados inválidos ou duplicados.") | O texto do backend, sem o "Erro:", e a dica de conferir se o CPF já está cadastrado |
| 403 | Usuário sem permissão para cadastrar |
| 500 | Mensagem genérica. O texto da exceção que o backend devolve nunca é exibido |
| Backend fora do ar | Falha de conexão |

O botão fica bloqueado durante o envio para evitar cadastro duplicado.

**Payload:**
- Só são enviadas propriedades do DTO, e os opcionais vazios são omitidos.
- `id` nunca é enviado. `dataCadastro` é a **data de adesão** da etapa "Adesão e convênios" (começa com hoje, obrigatória), enviada como Instant com a hora atual; o backend grava em `pessoas.data_cadastro`, `primeiraAdesao`, `ultimaAdesao` e na adesão dos convênios. Na edição o campo não aparece e não é enviado.
- Relacionamentos vão como `{ "id": n }`, e as datas como `YYYY-MM-DD`.
- CPF, CEP e telefones vão só com dígitos.
- `telefones` vai como `[{ telefone, principal }]`, sem `pessoa`, e `convenios` como `[{ id }]`.

**Maiúsculas:** todos os cadastros são gravados em MAIÚSCULAS.

- **Na digitação:** o `app-text-field` converte enquanto se digita, nos campos de texto sem máscara. Para um campo ficar de fora, use `[maiusculas]="false"`.
- **No envio:** os montadores do JSON (`membro-payload.ts` e `dependente.adapter.ts`) aplicam `maiusculas()` de novo.
- **Exceções:** e-mail, chave Pix e datas ficam como foram digitados.

**Vínculo militar:** matrícula, unidade, graduação, quadro e data de incorporação só ficam habilitados quando o tipo de vínculo é **MILITAR**, comparado pelo nome que vem de `/listar/tipo/vinculo`, sem diferenciar maiúsculas e acentos. Ao trocar para outro vínculo, esses campos são limpos e não são enviados. A instituição vale para qualquer vínculo.

**Vínculo conveniado:** quando o tipo de vínculo é **CONVENIADO**, aparece o campo "Empresa conveniada" na etapa de dados funcionais, e ele passa a ser obrigatório. Nos demais vínculos o campo não aparece, e a empresa não é enviada.

**Validação:** CPF, nome, data de nascimento e sexo são obrigatórios, e a empresa conveniada também, quando o vínculo é CONVENIADO. Outras obrigatoriedades do backend não foram informadas e por isso não foram inventadas. Há validação de formato de CPF, e-mail, CEP, telefone e datas.

**⚠️ Pendências do backend:**

1. **Foto:** enviada como data URL (`FOTO_FORMATO = 'data-url'`). O backend corta o que vem antes da vírgula e decodifica o Base64, tanto no cadastro quanto na edição.
2. **`POST /unidade/listar`:** o corpo enviado é `{ "id": idInstituicao }`. Falta confirmar se é isso que o backend espera.
3. **Campos de rótulo:** `Sexo` usa `sexo` e `FormaPagamento` usa `forma`. As demais entidades usam `nome`, `descricao`, `tipo` ou `sigla`. Se nenhum desses existir e a entidade tiver um único campo de texto, ele é usado. Os nomes de campo ficam em `LABELS`, no `cadastro-api.ts`.
4. **Referências:** falta confirmar que o backend aceita `{ id }` nos relacionamentos e só dígitos em CPF, CEP e telefone.
5. **Tipo de conta:** é texto livre, porque não há lista de valores confirmada.
6. **Serviço de CEP:** não existe, então não há preenchimento automático do endereço.

### Editar associado (`/pessoas/:id/editar`)

O botão **Editar** do cadastro do associado abre o mesmo formulário do cadastro, já preenchido (PR #6 do `back-novo`).

- **Carregamento:** o id da Pessoa vira o id do Associado (`GET associado/pessoa/{id}`), e o formulário é preenchido com `GET associado/dados/editar/{idAssociado}` (`AssociadoNovoDTO`).
- **Ordem do preenchimento:** vínculo → instituição → unidade e demais campos, para as regras de MILITAR e CONVENIADO não apagarem o que veio do banco.
- **CPF:** fica travado; o backend não altera CPF.
- **Convênios:** ficam de fora; são geridos na aba Convênios.
- **Salvar:** envia `PUT associado/editar` com o mesmo JSON do cadastro mais o `id` do Associado, e sem `convenios`. As regras de maiúsculas e de obrigatórios são as mesmas do cadastro. Ao salvar, volta ao cadastro com o aviso "Cadastro de … atualizado.".
- **Foto:** vai a atual (ou a nova). Se for removida, vai `""`, que o backend entende como remover.
- **Sair sem salvar:** pede confirmação.
- **Arquivos:** `cadastro-membro/form/membro-edicao.ts`, com testes em `membro-edicao.spec.ts`.
- **Dependentes e funcionários:** ainda não têm edição; o botão não aparece para eles.

### Detalhe da pessoa (`/pessoas/:id`) — ⚠️ dados fictícios

Ao clicar no nome de uma pessoa na lista, abre o detalhe. É **uma tela só** para membro, funcionário e dependente, e o que muda entre eles fica em `detalhe/models/perfil-config.ts`:

| Perfil | Abas | Documentos | Desligar / Reativar |
|---|---|---|---|
| Membro | Dados, Convênios, Indicações, Dependentes, Arquivos | Declaração de vínculo, Ficha, Contrato de adesão, Contrato de desligamento | Sim |
| Funcionário | Dados, Arquivos | Declaração de vínculo, Ficha | Sim |
| Dependente | Dados (com link para o titular), Arquivos | Ficha | Não |

- **Ações:** Editar (por enquanto leva a "em construção"), Documentos (prévia e impressão), Desligar (pede data e motivo, campos `data_desligamento` e `motivo_desligamento` de `Associado`) e Reativar.
- **Regras de documentos:** a declaração de vínculo só fica disponível com status ativo, e o contrato de desligamento só depois do desligamento. ⚠️ A confirmar.
- **Aba na URL:** `?aba=convenios`, para o "voltar" do navegador funcionar.

**Ficha do associado (dados reais):** o adaptador `detalhe/data/associado.adapter.ts` lê a entidade `Associado`, com a `Pessoa` dentro, exatamente como o Jackson a serializa:

- **Campos com "_" do Lombok:** `data_incorporacao`, `nome_guerra`, `data_nascimento`, `data_cadastro` e `motivo_desligamento` são lidos com esse nome, e a forma camelCase também é aceita.
- **Datas:** `LocalDate` vem em texto ou como `[a, m, d]`; `Instant` vem em ISO ou em segundos.
- **Imagens:** `imgPerfil` e `qrcodeValidador` (`byte[]` em base64) viram a foto e o QR code da ficha. Só JPEG, PNG, GIF e WebP são aceitos.
- **Indicador:** o link usa o id da **Pessoa** do associado indicador, não o id do Associado.
- **Campos novos na tela e na ficha:** título de eleitor e carteira (impressa/entregue).
- **Testes:** `associado.adapter.spec.ts`.

**Convênios do associado (dados reais):** tabela `convenios_associados` (`ConvenioAssociado`), pelas rotas de `convenios/` (ajustes no PR #5 do `back-novo`).

- **Aba Convênios:** mostra os ativos (`GET convenios/associado/{idAssociado}`), com o total mensal dos fixos, e o histórico de desligados (`GET convenios/associado/removidos/{idAssociado}`).
- **Adicionar:** escolhe um dos convênios de `GET convenios/fixos/nao/nativos/ativos` que ainda não esteja ativo e envia `POST convenios/convenio/{idConvenio}/associado/{idAssociado}`.
- **Desligar:** `POST convenios/convenio/associado/{idConvenioAssociado}` marca como DESLIGADO e mantém o histórico. Convênios **nativos** (ex.: mensalidade) não têm o botão.
- **Arquivos:** `detalhe/data/convenio.adapter.ts` e `detalhe/abas/aba-convenios.ts`, com testes em `convenio.adapter.spec.ts`.

**Indicações (dados reais):** usam as rotas do PR #4 do `back-novo`.

- **Aba Indicações do associado:** `GET associado/indicados/{idAssociado}/resumo` (`IndicacaoDTO`). Mostra o total e quantas estão ativas (mesmo critério do `contarIndicacoesAtivas`), com nome, CPF, adesão e status. O nome abre o cadastro do indicado.
- **Campo "Indicado por" do cadastro:** `GET associado/indicadores?filtro=` traz só associados ATIVOS e usa o **id do Associado**, que é o que `AssociadoNovoDTO.associadoIndicador` espera. A busca anterior usava a lista de pessoas e enviava o id da Pessoa.
- **Arquivos:** `detalhe/data/indicacao.adapter.ts`, com testes em `indicacao.adapter.spec.ts`.

**Dependentes (dados reais):** usam o `DependenteController`, com os ajustes do PR #3 do `back-novo`.

- **Aba Dependentes do titular:** lista em `GET dependente/titular/{idPessoaTitular}`, com parentesco, CPF, nascimento, agregado e status. Cada nome abre o detalhe do dependente.
- **Incluir dependente:** formulário em janela que envia `POST dependente/novo` (`DependenteNovoDTO`). Nome, data de nascimento e sexo são obrigatórios; o CPF é opcional (por exemplo, criança sem CPF), mas é validado quando preenchido. Os textos vão em MAIÚSCULAS. O usuário escolhe **Dependente direto**, que exige o parentesco (lista de `dependente/parentesco`), ou **Agregado**, que exige o tipo de vínculo agregado (lista de `dependente/listar/tipos/agregado`). Só o campo do tipo escolhido é enviado, junto com `agregado: true/false`, e o backend valida a mesma regra (PR #3).
  - O `tipoPessoa` vai como o tipo "DEPENDENTE" de `/tipo/pessoas/listar`.
  - O `dataCadastro` não é enviado; o backend usa a data atual.
  - CPF duplicado mostra a mensagem do servidor.
- **Listas do formulário:** `dependente/parentesco`, `dependente/listar/tipos/agregado`, `/sexo/todos` e `/estado/civil/todos`.
- **Detalhe do dependente:** vem de `GET dependente/listar/dependente/pessoa/{idPessoa}`, com titular, parentesco, agregado e data de inclusão.
  - **Desligar e reativar:** usam `dependente/desligar/{id}` e `dependente/reativar/{id}`, só com confirmação, porque o backend não registra motivo para dependente.
- **Link sem o tipo da pessoa:** quando a tela não sabe o tipo, tenta associado e, se receber 404, dependente.
- **Arquivos:** `detalhe/data/dependente.adapter.ts`, com testes em `dependente.adapter.spec.ts`.

**Arquivos (dados reais):** a aba Arquivos usa o `ArquivoPessoaController` para qualquer pessoa real (associado, funcionário ou dependente); só as pessoas inventadas pela demonstração continuam de exemplo.

- **Rotas:** `GET files/pessoa/{idPessoa}` lista, `POST files/upload` envia (multipart com `pessoaId`, `arquivo`, `departamentoId` e `nome`), `GET files/api/file/{id}` baixa e `DELETE files/{id}` remove (PR #2 do `back-novo`).
- **Departamento:** a categoria do envio é o departamento, vindo de `GET departamento/todos`.
- **Limites:** PDF, PNG ou JPG de até 10 MB. O backend precisa de `spring.servlet.multipart.max-file-size=10MB`, também incluído no PR #2.
- **Arquivos:** `detalhe/data/arquivo.adapter.ts`, com testes em `arquivo.adapter.spec.ts`.

**Ficha em PDF:** "Ficha do associado", no menu Documentos, chama `POST /ficha/associado/3/{idAssociado}` (`ficha_associado.jasper`) e mostra o PDF com Imprimir e Baixar. O backend ignora o `idEmpresa` da rota e usa a empresa 3, que está fixa no `AssociadoReport`.

**Rota do detalhe:** `GET /associado/pessoa/{idPessoa}` (PR #1 do `back-novo`), configurada em `DETALHE_API`, no arquivo `detalhe/data/pessoa-detalhe-integrada.ts`. Ela recebe o **id da Pessoa**, o mesmo da lista.

- **Cadastro de associado:** vem do servidor, com o aviso "Integração parcial".
- **Desligar e reativar do associado:** `POST associado/desligar/{id}?motivo=&dataDesligamento=` (data do formulário enviada como Instant ao meio-dia UTC) e `POST associado/reativar/{id}?dataReinclusao=`. Os dois **viram pedidos** que só valem depois do deferimento; o 400 `{"error": ...}` (ex.: diretor ativo) aparece no diálogo.
- **Continuam de demonstração:** cadastro de funcionário e os demais documentos (declaração e contratos).
- **404:** a tela mostra "Cadastro não encontrado".
- **Formatos aceitos:** o adaptador lê as duas versões da entidade, com `Instant`/`LocalDate` ou com `Date`, foto em `imgPerfil` ou em `foto`, e `Conta` com `numero_conta`/`pix`/`operacao` ou com os nomes do DTO.

**A confirmar:**
- Os campos de `EnderecoPessoa` e `Conta`; hoje usamos os mesmos nomes do `AssociadoNovoDTO`.
- O campo de texto de `EstadoCivil`, `TipoVinculo`, `Unidade`, `Graduacao`, `Quadro`, `TipoSocio` e `TipoPix`.

**Para integrar o restante:** implemente os métodos de `PessoaDetalheFonte` em `PessoaDetalheIntegrada` à medida que os endpoints existirem e, no fim, apague `pessoa-detalhe.demo.ts`. Os documentos já aceitam PDF vindo da API, com as opções Imprimir e Baixar.

**Faltam do backend:** os endpoints acima, os campos do funcionário (cargo, setor e admissão são provisórios) e as categorias de arquivo (hoje: Documentos pessoais, Comprovantes, Contratos, Outros).

### Recuperação de senha

O link "Esqueci minha senha" não aparece porque ainda não existe fluxo real no backend. Ele será adicionado quando esse fluxo existir.
