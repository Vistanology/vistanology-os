# Implementação e decisões · Phase 01

A retenção é um `appointment` com estado `pending` e motivo `payment_hold`. Agenda, recepção, site e chamador WhatsApp sintético disputam a mesma exclusão GiST por identidade profissional, intervalo e buffer. `manual_approval` mantém o prazo original da Aurora. A política é opt-in por procedimento, configurada sob permissão de clínica e com versão registrada no snapshot. Duração deriva do intervalo usado e o buffer de ocupação permanece congelado na retenção.

| Decisão | Implementação |
|---|---|
| Uma política central | `scheduling_deposit` calcula centavos e o trigger de inserção intercepta cada escritor de `appointment`. O domínio público usa um único núcleo SQL e a agenda administrativa continua usando o inventário comum. |
| Locks e relógio | Agenda do estabelecimento, regra semanal, ocupação do profissional e linha quando pertinente. O procedimento é travado para capturar configuração coerente. Rotas usam locks da Aurora. Revalidação temporal com `clock_timestamp()` após esperas e predicado estrito `observado < prazo`. [PostgreSQL 18 — relógios](https://www.postgresql.org/docs/18/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT) |
| Expiração durável | Worker busca por índice em lotes de 200 com `FOR UPDATE SKIP LOCKED`. Leitura pública e recepção enxergam retenção vencida como expirada. Novo ocupante pode consolidar vencimentos do profissional no banco antes da exclusão GiST. Uma atualização grava histórico, auditoria e outbox na mesma transação. |
| Confirmação futura | A transição escopada de confirmação exige linha ativa e prazo aberto. O proprietário do schema pode exercitá-la em PostgreSQL de teste. A API e o worker carecem do grant. Na Phase 02 a chamada dependerá de recebimento verificado e conciliação. |
| Reagendamento provisório | Mesmo procedimento, profissional, duração, buffer e prazo. A nova vaga precisa ser compatível com a versão vigente e o fuso do snapshot. Suspender publicação ou alterar termos bloqueia o movimento e permite cancelamento da retenção ativa. |
| Falha concorrente | O banco preserva a reserva original em conflito. Exclusão GiST, deadlock ou serialização chegam como conflitos, com retry orientado quando aplicável. Repetir com a mesma chave de criação recupera a mesma operação. |
| Sem estado financeiro nesta fase | A agenda guarda uma condição comercial e a trilha da transição. O ledger, os pagamentos e a conciliação seguem separados para a Phase 02. Um evento tardio deve registrar o crédito e abrir revisão nessa fase, com a ocupação terminal preservada. |

As migrations [0056](../../../packages/foundation/migrations/0056_transactional_scheduling.sql), [0057](../../../packages/foundation/migrations/0057_scheduling_projections.sql) e [0058](../../../packages/foundation/migrations/0058_scheduling_sessions.sql) acrescentam o domínio, as projeções e a sessão pública verificável. Nenhuma migration histórica da base aprovada foi editada.
