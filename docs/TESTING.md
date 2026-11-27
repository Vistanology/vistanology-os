# Testes

`npm test` executa a integração com PostgreSQL real no banco `vista_test`. `npm run test:e2e` usa a API local, PostgreSQL e Edge com 1440 e 390 px. `npm run test:pwa` usa a compilação de produção e verifica instalação, atualização, cache e nove larguras de tela. Execute as duas suítes de navegador em sequência para liberar as portas locais.

`npm run db:verify-restore` exercita backup e restauração de `vista_dev` em uma base nova, com a árvore de objetos, políticas de RLS e dados sintéticos. As evidências de cada etapa ficam em `reports/`.

A [matriz dos cenários de aceite](ACCEPTANCE.md) indica a cobertura exercitada. O [estado da implementação](IMPLEMENTATION_STATUS.md) registra o que ainda depende do ambiente de homologação.
