# Verificação Aurora — execução em andamento

Base: 0342cb3. Branch: release/v1.2-aurora. Data: 29/11/2026.

## Antes das mudanças

- npm test: 31 integrações PostgreSQL passaram.
- npm run test:e2e: 4 passaram.
- npm run test:pwa: 2 passaram.
- npm run typecheck, build, db:check: passaram.
- npm run lint: falhou em import Page sem uso no reprodutor da galeria anterior; import removido.

## Depois das primeiras mudanças

- npm test: 34 passaram (31 integração + 3 agrupamento/saudação), antes de acrescentar teste de diagnóstico da fila.
- npm run test:e2e: 4 passaram em 46,2s, após atualizar navegação para retorno explícito à OS e menu de conta.
- npm test: execução seguinte com teste de fila acrescentado: 35 passaram (32 PG + 3 unitários), em 20,94s.
- npm run test:pwa: 2 passaram em 14,4s após adaptar o teste para abrir Filtros antes de interagir.
- Lint, typecheck, build e db:check passaram.
- Restauração separada passou: 49 migrations, 63 tabelas com RLS forçado, 4 organizações, 30 pacientes, 206 agendamentos e 8 obrigações.
- scripts/aurora-verify-browser.ts passou em Edge: cenário Horizonte, 10 larguras, cabeçalho clínico 60/64px, nenhuma navegação OS no contexto, grupos acessíveis, diário posicionado e seletor com busca. Dados em baseline/browser-check.json.

Uma primeira execução E2E após alterar o shell falhou ao procurar Compromissos dentro da clínica; o teste foi adaptado ao percurso real via central. Nenhuma asserção de negócio foi removida.

Auditoria read-only de fila: baseline/operational-audit.json. Imagens anteriores e ZIP preservados. Galeria final da V1.2 ainda não produzida.
