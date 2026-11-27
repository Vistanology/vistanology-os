# Evidências do agendamento público · 27 de novembro de 2026

- 18 testes de integração passaram em PostgreSQL real. O teste da reserva pública verifica catálogo opt-in, combinação publicada, horário bloqueado pela reserva pendente, prazo útil, aprovação manual e automática, expiração, reagendamento e cancelamento com credencial opaca.
- O cenário confirma presença com repetição idempotente e registra entrega simulada de WhatsApp apenas após opt-in. As mensagens exibem contato mascarado e conteúdo administrativo genérico.
- Duas jornadas passaram no Edge em desktop e mobile. A reserva foi solicitada em contexto de navegador sem sessão. A clínica aprovou e a pessoa consultou e cancelou pelo link.
- Lint, typecheck, build, migrations e auditoria do npm passaram.

[Reserva no desktop](desktop-reserva-publica.png) · [Confirmação no celular](mobile-reserva-confirmada.png)
