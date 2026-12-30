import { carregarConfiguracaoInicial } from './app/core/config/configuracao-inicial';

// Primeiro a configuração da empresa (endereço da API, nome, logo, termos e situação);
// só depois o resto da aplicação é carregado, já com esses valores.
carregarConfiguracaoInicial()
  .catch(() => undefined)
  .then(() => import('./bootstrap'))
  .then((m) => m.iniciar())
  .catch((err) => console.error(err));
