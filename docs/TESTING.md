# Testes

`npm test` executa a integração com PostgreSQL real no banco `vista_test`. `npm run test:e2e` usa a API local, PostgreSQL e Edge com 1440 e 390 px. `npm run test:pwa` usa a compilação de produção e verifica instalação, atualização, cache e nove larguras de tela. Execute as duas suítes de navegador em sequência para liberar as portas locais.

Use os comandos npm para executar as suítes que compartilham `vista_test`. O executor reserva a porta local 35432 durante toda a rodada para impedir execuções concorrentes. Para as suítes de navegador, ele também verifica 3001 e 5173 antes de preparar os dados. Se uma porta estiver ocupada, consulte `npm run dev:status` e confirme qual processo está usando a porta. Encerre o ambiente de desenvolvimento pelo terminal em que foi iniciado. O Playwright inicia servidores próprios para os testes.

`npm run db:verify-restore` exercita backup e restauração de `vista_dev` em uma base nova, com a árvore de objetos, políticas de RLS e dados sintéticos. As evidências de cada etapa ficam em `reports/`.

A [matriz dos cenários de aceite](ACCEPTANCE.md) indica a cobertura exercitada. O [estado da implementação](IMPLEMENTATION_STATUS.md) registra o que ainda depende do ambiente de homologação.
