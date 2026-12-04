# Regressão e evidências da Phase 01

Ambiente verificado em 03 e 04/12/2026. Windows, Node 26.13.0, npm 11.20.0, PostgreSQL 18.7 real e Microsoft Edge. Usou dados sintéticos e os executores npm, com as suítes de `vista_test`/portas 3001 e 5173 em sequência.

## Migrations e dados históricos

- Três migrations aditivas `0056–0058`. As 59 migrations passaram em banco vazio isolado, com a exclusão GiST presente.
- `npm run db:migrate` passou sobre o histórico de `vista_dev`. A aplicação das duas primeiras preservou os 222 registros e o digest de ID, estado e horário agregado. A adição da sessão pública preservou o mesmo digest `b6f5024e8ab87a73de57ded918e56139`. Nenhuma pendência ficou sem motivo.
- A inspeção de catálogo confirmou 64 tabelas com RLS forçado, incluindo as sessões públicas. A API não tem leitura direta da tabela de sessões. API e worker não têm permissão para confirmar retenções. Os hashes das três migrations aplicadas coincidiram com os arquivos locais.
- A configuração comercial segue desligada por padrão. As políticas de 15 minutos usadas nos testes são sintéticas.

## Ocorrências diagnosticadas

1. Na primeira suíte focada, seis casos usavam o mesmo profissional global e o mesmo dia em fixtures independentes. Um hold real de um caso anterior ocupava a vaga do caso seguinte. Os dias das fixtures foram separados, mantendo o compartilhamento explícito no cenário de disputa entre organizações. A repetição focada passou.
2. A primeira execução geral detectou uma atribuição insegura de dois IDs em TypeScript estrito. A validação explícita corrigiu a compilação. Uma tentativa de construir o URL da base isolada no PowerShell errou a precedência do operador `-replace`. A execução corrigida completou a instalação limpa.
3. A primeira execução da versão com sessões persistidas passou nove de dez testes focados. O observador de espera baseava-se em `pg_stat_activity` dentro da transação que mantinha o lock. A verificação passou a cruzar o lock concedido e o concorrente não concedido em `pg_locks`. A repetição focada observou a espera e passou 10/10.
4. A regressão intermediária já tinha passado com 54 integrações, 42 jornadas Edge e 3 PWA antes do endurecimento da sessão. As evidências finais correspondem à versão com verificação de emissão, validade, revogação e canal.

[Mapa dos 48 cenários](test-matrix.md) · [Medições](performance.md)

## Execução final em 04/12/2026

| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build`, `npm run db:check` | Todos concluídos com código 0. |
| `npm run db:migrate` | 59 migrations no banco local. As suites Edge e PWA reaplicaram a checagem de migrations em `vista_test`. |
| `npm test -- --disableConsoleIntercept` | 56/56 em nove arquivos, 52,61 s. Inclui a repetição da medição de desempenho. |
| `npm run test:e2e -- --reporter=line` | 42/42, 21 desktop e 21 mobile emulado, em 4,0 min. |
| `npm run test:pwa -- --reporter=line` | 3/3, em 15,1 s. |
| `npm run db:verify-restore` | 59 migrations, 64 tabelas com RLS forçado e 222 agendamentos preservados em cópia isolada. |
| `npm run dev:status` | PostgreSQL, supervisão, API, worker e web ativos. API respondeu `ok` e a página web respondeu HTTP 200. |

As 98 capturas rastreadas regravadas pelas suítes foram repostas a partir de `a0f4e31`. O diff de `reports/` ficou vazio. O inventário dos 176 arquivos de evidência não rastreados manteve o SHA-256 `9F8B18941EB2F58128F2003CE061DDC7F7B1C9A601E5C41B3EF6E34BB8D2AE3D`. Arquivos da referência Optical, do Laboratório Aero e assets públicos conferiram com a base aprovada.
