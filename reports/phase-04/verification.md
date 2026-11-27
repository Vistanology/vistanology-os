# Evidências de agenda e pacientes · 27 de novembro de 2026

- 17 testes de integração passaram em PostgreSQL 18.7. A cobertura inclui cadastro e histórico, importação CSV/XLSX, separação de contatos coincidentes, fórmulas rejeitadas, autorização manual do convênio, preço e prazo administrativos persistidos.
- Duas clínicas disputaram o horário do mesmo profissional. Uma transação confirmou a reserva e a outra recebeu apenas a indisponibilidade. A exclusão GiST bloqueou também a tentativa de gravar a sobreposição diretamente no banco.
- O Edge executou duas jornadas em 1440×900 e 390×844. As jornadas passaram por onboarding, cadastro e importação CSV, agendamento, calendário mensal, reagendamento e cancelamento.
- Lint, typecheck, build, verificação das migrations e auditoria passaram. O npm reportou zero vulnerabilidades. Persistem avisos de descontinuação de dependências de empacotamento.
- As capturas abaixo foram produzidas com dados sintéticos.

[Agenda desktop](desktop-agenda.png) · [Agenda mobile](mobile-agenda.png) · [Pacientes mobile](mobile-pacientes.png)
