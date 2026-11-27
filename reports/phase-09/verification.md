# Fase 09 · Comunicação e gestão

Foram executados 23 testes de integração no PostgreSQL 18.7. O chat privativo foi exercitado com envio duplicado em concorrência, histórico, busca, leitura, preferências e tentativa de acesso por proprietário que não participava da conversa. Outro teste fechou um mês por fuso local, conservou duas versões, gerou PDF, XLSX e CSV, conferiu a auditoria e recusou exportação em outro estabelecimento.

As duas jornadas no Edge, em 1440 e 390 px, criaram uma conversa, enviaram uma mensagem, geraram um relatório, baixaram o PDF, consultaram a auditoria e abriram os compromissos. As capturas desta pasta usam somente dados sintéticos. Lint, typecheck, build, migrations e auditoria npm passaram.

A retenção automática de mensagens e avisos é de 365 dias. As trilhas de negócio ficam separadas das mensagens. A comunicação tem avisos internos persistentes e toast com SSE. Push fica para a fase 11. Convites continuam na caixa própria da central e os avisos públicos de reserva e lista de espera usam a entrega simulada já implementada.
