# Regressão do Vista Pay

Execução em 04/12/2026 sobre o checkpoint aprovado `3a3fce0`. A revisão inclui ambiente histórico, banco vazio, papéis efetivos, regressão Aurora e restauração isolada. As suítes que usam `vista_test` e portas 3001/5173 são serializadas pelos comandos npm do repositório. Todos os dados dos cenários são sintéticos.

Na primeira execução focada, o alvo de conflito do Inbox gerou ambiguidade entre coluna e parâmetro PostgreSQL. A inserção passou a nomear a restrição. A repetição exercitou autenticação, persistência, 200 após commit e deduplicação. A checagem inicial de tipos encontrou uma importação ausente na rota administrativa de estorno e foi repetida após a correção.

Os cinco arquivos de migration são aditivos. O digest de IDs, estados e horários manteve `b6f5024e8ab87a73de57ded918e56139` para os 222 agendamentos de `vista_dev`. A instalação vazia registrou 64 migrations e 71 tabelas com FORCE RLS. O catálogo confirmou o papel financeiro via função de job, com acesso direto negado à confirmação e à escrita na agenda, e acesso negado aos papéis comuns para a aplicação financeira.

[Testes e cenários](test-matrix.md) · [Desempenho](performance.md) · [Homologação Sandbox](sandbox-homologation.md)

## Execução final

| Verificação | Resultado |
|---|---|
| Lint, typecheck, build e `db:check` | Código 0 em cada comando. |
| Testes focados | 13/13, com 10 cenários de integração e 3 contratos do adaptador. |
| `npm test -- --disableConsoleIntercept` | 69/69 em 11 arquivos, 63,95 s. |
| `npm run test:e2e -- --reporter=line` | 42/42 em Edge, 21 desktop e 21 mobile emulado, 4,5 min. |
| `npm run test:pwa -- --reporter=line` | 3/3, 18,1 s. |
| `npm run db:verify-restore` | 64 migrations, 71 tabelas com FORCE RLS, 222 agendamentos e os grants financeiros conferidos. A base de demonstração está sem intenções, inbox e movimentos por padrão. |
| Ambiente local | API e web respondem. A consulta de fila com a credencial independente Vista Pay retornou `idle`. |

Nenhum arquivo de `apps/web/` divergiu de `3a3fce0`. As 97 capturas rastreadas geradas pelas suítes foram repostas a partir do checkpoint. O inventário original dos 176 artefatos não rastreados manteve o SHA-256 `9F8B18941EB2F58128F2003CE061DDC7F7B1C9A601E5C41B3EF6E34BB8D2AE3D`. A versão Aurora foi preservada em `74c121a`.
