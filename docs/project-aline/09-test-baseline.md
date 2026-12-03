# Baseline de testes · Phase 00

Execução em 03/12/2026. Código exercitado: `74c121a1cb56c07bdd760c96c0da1783500b0cc4`. Windows, Node 26.13.0, npm 11.20.0, Vite 8.4.0, Vitest 5.1.2, Playwright 1.65.1, canal Edge e PostgreSQL 18.7. Usou dependências e ferramentas já instaladas no workspace. As suites com `vista_test` e portas 3001/5173 rodaram em série pelo executor npm, que mantém o lock e verifica as portas.

| Verificação | Saída efetiva |
|---|---|
| `npm run lint` | OK, código 0. |
| `npm run typecheck` | OK, TypeScript sem emissão, código 0. |
| `npm run build` | OK, compilação TypeScript e Vite. Entradas JS iniciais com 273,80 kB (83,67 kB gzip) e chunk workspace com 260,21 kB (63,99 kB gzip). Tamanhos emitidos pelo build, sem medir latência de produção. |
| `npm run db:check` | OK, verificação do Drizzle. |
| `npm ls --depth=0` | OK, instalação local coerente com manifests. A consulta ao registro de advisories registrada no [RC Gate Aurora](../../reports/v1.2-aurora-final/CHECKPOINT.json) é evidência histórica. A Phase 00 não fez nova consulta de advisories. |
| `npm test` | 46/46 em 8 arquivos, 49,72 s, com PostgreSQL real. |
| `npm run test:e2e -- --reporter=line` | 40/40 em 4,1 min, 20 desktop a 1440 px e 20 mobile emulado a 390 px. Aplicou migrations em `vista_test` e fez seed sintético dentro do executor. |
| `npm run test:pwa -- --reporter=line` | 3/3 em 18,6 s, incluindo aparência, instalação/atualização/cache e teclado em dez larguras. Refez build e preparo de `vista_test` no executor. |
| `npm run db:verify-restore` | OK. Dump privado de `vista_dev`, restauração em base separada e igualdade das contagens. 56 migrations e 63 tabelas com RLS forçado. O script verifica visibilidade por vínculo, contexto cruzado e ausência de contexto na cópia. |

## Comportamentos exercitados

- Autenticação e reset, revogação, papéis e produto, RLS e pool, configuração e seletores de contexto.
- Agenda e concorrência anônima, ocupação do profissional entre clínicas e buffers, expiração, replay público, fila e retorno.
- Pacientes com edição concorrente e homônimos, financeiro paginado e centavos, espera, contratos, chat interno, notificações e testes de cache PWA.
- Mudanças e conflitos da UI em Edge desktop/mobile emulado, foco e movimento reduzido no seletor, preferências Aero. O checkpoint de aceite visual pessoal e assistivo manual permanece vigente.

## Ocorrências e preservação

A primeira checagem de titularidade do supervisor apenas leu o estado e recusou prosseguir devido ao padrão aplicado sobre a linha de comando multilinha do host. A verificação corrigida confirmou supervisor Codex e PIDs responsáveis pelas duas portas. API, worker e Vite de demonstração foram pausados durante as suítes que usam essas portas e reiniciados ao final. `npm run dev:status` voltou com todos os componentes ativos, a API respondeu `ok` e a web respondeu HTTP 200.

Playwright exibiu aviso do Node sobre `NO_COLOR` e `FORCE_COLOR`. Os testes regravaram 98 capturas rastreadas em diretórios de evidência. Elas foram repostas byte a byte a partir do commit de base. `git diff --exit-code -- reports` passou e os 176 arquivos inicialmente não rastreados tiveram inventário idêntico antes/depois. SHA-256 do inventário em ordem `git ls-files`, com cada linha no formato hash + espaço + caminho e LF como separador: `9F8B18941EB2F58128F2003CE061DDC7F7B1C9A601E5C41B3EF6E34BB8D2AE3D`.

## Limites da evidência

As migrations foram executadas no banco local de teste existente. A restauração comprova equivalência em uma base nova a partir de dump, com dados sintéticos. A Phase 01 acrescenta ensaio de migração a partir de instalação limpa e de registros anteriores. A cobertura atual não atesta Pix, Cloud API, conversação pública, acessibilidade assistiva real, infraestrutura pública, trânsito de webhooks ou reconciliação entre provedores. [Roteiro dos novos testes](08-implementation-roadmap.md) · [Aceite Aurora](../V1.2_ACCEPTANCE.md)
