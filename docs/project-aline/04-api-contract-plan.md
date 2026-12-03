# Plano de contratos de API e eventos

Os contratos abaixo são propostas. O [estado atual](00-current-state.md) aponta as rotas existentes. Manter a API pública Aurora e os seus formatos. O novo caminho recebe versão ou namespace próprio conforme ganhe semântica comercial. Contratos de domínio e clientes recebem tipos constantes e validação no servidor com Zod. Para UI, retornar projeções nomeadas e compatíveis, com cursor e paginação onde necessário.

| Fase | Superfície proposta | Entrada e efeito | Identidade |
|---|---|---|---|
| 01 | `GET /api/public/clinics/:slug` e rotas atuais de disponibilidade | Reutilizar catálogo e slots, expondo apenas informação publicada que a interface requer. Datas civis interpretadas no fuso da clínica. | Pública, com limite e resolução de tenant por slug. |
| 01 | `POST /api/public/v1/clinics/:slug/holds` | `serviceId`, `professionalId`, dia, início escolhido e os dados mínimos de contato. Chave de idempotência separada. Retorna ID opaco, prazo UTC, motivo e status da reserva, snapshot resumido e capacidade de gestão. | Sessão anônima vinculada à intenção e organização. Entrada WhatsApp chama o mesmo comando internamente. |
| 01 | `POST /api/public/v1/reservations/view`, `.../cancel`, `.../reschedule` | Token opaco no corpo, ID e novo dia/início nas ações pertinentes. Cancelar e reagendar obedecem aos prazos e à situação atual. Em conflito, retornar estado autorizável e opções para nova consulta. | Capacidade de ação limitada à reserva, armazenada como hash e invalidação clara. |
| 02 | `GET /api/organizations/:organizationId/payment-intents` e detalhe | Filtros, cursor estável e saldo por centavos. Expor valor reconciliado, status, alerta e correlação. | Sessão verificada, organização/produto ativos e permissão financeira. |
| 02 | `POST /api/webhooks/asaas/:connectionAlias` | Validar token da conexão, persistir envelope mínimo com ID de evento e retornar 200. Processar em worker. Resposta pública de status da reserva só mostra informações autorizadas. | Conexão resolvida no servidor, segredo próprio de webhook. |
| 02 | `POST /api/organizations/:organizationId/payment-intents/:id/review` | Registrar ação autorizada de conciliação, nova tentativa ou pedido de estorno, com versão e motivo. O passo financeiro só transita após prova do provedor. | Permissões específicas de conciliação e estorno, auditoria e reautenticação conforme risco. |
| 03/05 | `POST /api/public/v1/reception/sessions`, `POST .../:sessionId/messages`, `GET .../:sessionId/messages` | Resolver estabelecimento, criar sessão limitada, registrar mensagem com ID idempotente, paginar eventos. Adaptador pode responder com menu, FAQ, horários, confirmação ou handoff. | Token de sessão web revogável e vinculado ao tenant/conversa. |
| 03 | `GET /api/organizations/:organizationId/reception/conversations`, `POST .../:id/claim`, `.../:id/reply`, `.../:id/release` | Fila paginada, assumir, responder e devolver a conversa. O controle desatualizado gera conflito. | Equipe com permissão de atendimento, atribuição vigente para responder e acesso de proprietária auditado. |
| 04 | `GET` e `POST /api/webhooks/meta` | Verificação de inscrição, validação dos callbacks, normalização de mensagem e status e deduplicação. Responder rapidamente após persistir o evento. | Configuração de app e origem de canal vinculada ao tenant e ambiente. |

## Semântica

- `201` cria um recurso, `200` recupera resultado confirmado ou reconhece webhook conforme o provedor, `202` indica trabalho assíncrono aceito no API administrativo. `400` ou `422` para entrada inválida conforme o contrato, `401/403` para autenticação/permissão, `404` para recurso oculto ou indisponível, `409` para versão, horário ou chave em conflito, `429` com `Retry-After` para limite público e `503` para indisponibilidade transitória. Usar códigos de domínio estáveis e mensagens em português.
- Catálogo pode ser cacheado com invalidação e só conter dados publicados. Disponibilidade, sessões, Pix, prontidão da reserva e respostas autenticadas usam `no-store`. A janela oferecida é informativa. Criação, reagendamento e confirmação revalidam no servidor.
- Datas de eventos em UTC, dia solicitado no fuso IANA do tenant, moeda explícita `BRL` e todos os valores de domínio em centavos. Preço, conta do provedor, estado financeiro e permissão são derivados no backend.
- Dados de retorno incluem `requestId` e, quando aplicável, `operationId`. Logs e eventos excluem token de gestão, QR, contato completo, conteúdo clínico e segredos. As ações da UI refazem consulta depois de alteração.

## Eventos internos planejados

`booking.hold.created`, `booking.hold.expired`, `payment.charge.requested`, `payment.receipt.verified`, `payment.review.required`, `payment.refund.verified`, `booking.confirmed`, `conversation.handoff.requested` e `conversation.assigned`. Cada evento persiste versão, tenant, entidade, ID, instante e correlação, com payload mínimo. Efeitos repetíveis usam chave de operação e consumidor. Métricas do painel exigem definições estáveis e devem poder ser reconciliadas com os registros que as originaram.
