# Regressão Nexus

Na atualização **Final Connection**, a partir de `922b286`, passaram 89 testes unitários e de integração com Node 24.22.3. A primeira tentativa no Node 26.13.0 foi interrompida por uma falha nativa do V8 em `aurora-public.integration.test.ts`. Lint, typecheck, build e verificação de migrations passaram nessa atualização. As jornadas Edge e PWA abaixo são os resultados do checkpoint anterior. Agenda, painel e API locais responderam HTTP 200.

A suíte final passou com 88 testes de integração, 44 jornadas Edge e 3 testes PWA. Lint, typecheck, build institucional, build da Aline, migrations e restauração local passaram. A auditoria npm registrou zero alertas. Ao término, agenda, painel e API responderam HTTP 200. As 98 capturas históricas escritas pelas suítes foram restauradas ao checkpoint anterior.

A base é o commit `23a8cd7`. O teste adicional da Graph diferencia token inválido ou expirado, titular divergente, WABA ou número incorretos, escopo, atribuição, saúde e inscrição. O teste bidirecional usa evento assinado e transporte simulado em PostgreSQL. Ele verifica isolamento do destinatário e da WABA, evento repetido e fora de ordem, pré-reserva, consulta que não confirma sem evidência do provedor, evento de falha de entrega, registro único no ledger, atendimento humano e retomada.

O build institucional manteve os mesmos artefatos Optical. As capturas Nexus usam um diretório novo. A verificação comparou 228 agendamentos com a restauração Omega, incluindo os 222 históricos, e encontrou igualdade byte a byte. A restauração Nexus manteve 86 tabelas FORCE RLS e 81 migrations. O hash bruto da migration 0079 em `vista_test` correspondeu a uma variante de terminadores de linha do ensaio inicial. A definição das funções novas ou alteradas ficou idêntica entre desenvolvimento e teste.

Os resultados finais da suíte, dos checks e da preservação estão no [checkpoint](CHECKPOINT.json). O [relatório visual e de desempenho](../../../reports/project-aline-nexus/README.md) contém as novas medições. Os dados históricos de latência de domínio estão no [Omega](../omega/PERFORMANCE.md).
