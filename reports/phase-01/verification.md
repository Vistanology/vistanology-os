# Evidências da fundação · 27 de novembro de 2026

| Verificação | Resultado |
|---|---|
| Ambiente | Node 26.13.0, npm 11.20.0, PostgreSQL 18.7. |
| Banco | ZIP com SHA-256 conferido. Socket em 127.0.0.1:55432. Migrations e seeds aplicados em vista_dev e vista_test. |
| Instalação | `npm ci` passou. Auditoria reportou 0 vulnerabilidades. Drizzle Kit ainda usa um carregador legado, com esbuild substituído pela versão corrigida. |
| Análise e build | Lint, TypeScript estrito, build de API/worker/web e checagem das migrations passaram. |
| Integração | 9 testes passaram. Cobrem verificação, login, recuperação, revogação, escopo, limites de papéis, suspensão, RLS, FKs, outbox e disputa concorrente de lease. |
| Navegador | 2 jornadas passaram no Edge em 1440×900 e 390×844. Cada jornada autentica, alterna clínicas e encerra a sessão. |

O teste inicial de autenticação atingiu o limite de login ao compartilhar um IP entre vários clientes. Os clientes sintéticos passaram a ter endereços distintos. A API usa o endereço observado pelo servidor para o limitador.

## Capturas

- [Login desktop](desktop-login.png)
- [Seleção desktop](desktop-estabelecimentos.png)
- [Login mobile](mobile-login.png)
- [Seleção mobile](mobile-estabelecimentos.png)

A revisão verificou a leitura, a hierarquia do formulário, áreas de toque e identificação do contexto atual. A tipografia definitiva e a validação nas demais larguras pertencem ao trabalho de design posterior.
