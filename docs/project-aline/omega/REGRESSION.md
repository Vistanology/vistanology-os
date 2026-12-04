# Regressão Omega

| Verificação | Resultado |
| --- | --- |
| `npm test` | 86 testes em 16 arquivos |
| `npm run test:e2e` | 44 jornadas Edge, 22 desktop e 22 mobile |
| `npm run test:pwa` | 3 testes |
| `npm run lint`, `npm run typecheck` | Aprovados |
| `npm run build`, `npm run build:aline-demo` | Aprovados |
| `npm run db:check`, `npm run db:migrate` | Aprovados, 79 migrations |
| `npm run db:verify-restore` | Restauração em banco isolado e conferência das permissões |
| História e políticas | 222 agendamentos históricos byte a byte, 86 tabelas FORCE RLS |
| Evidências Aurora e histórico Git | 99 capturas da rodada final restauradas ao checkpoint, 176 evidências anteriores fora do índice verificadas por hash |
| Auditoria npm | Zero alertas após atualizar `cross-spawn` para 7.1.1 |

A primeira execução Edge passou 42 jornadas e encontrou um erro na numeração das opções da agenda Aline. A correção foi verificada nos dois perfis Edge e na segunda regressão completa. Após os ajustes finais foram repetidos a regressão completa, os quatro testes direcionados da Meta e a jornada visual sintética com os layouts finais. A agenda, o painel, a API e as três minutas responderam HTTP 200 com a demonstração restabelecida.

A checagem automatizada axe não encontrou violações nas telas de dados da cliente e histórico da recepção após tornar a região de histórico acessível por teclado. A jornada e as capturas cobrem 10 larguras e iPhone emulado. Continuam pendentes a revisão assistiva manual, o teste em aparelho físico e o aceite visual do fundador.

[Capturas e métricas](../../../reports/project-aline-omega/README.md) · [Advisory da dependência](https://github.com/advisories/GHSA-w3gc-668g-rf8f)
