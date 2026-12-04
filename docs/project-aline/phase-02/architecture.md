# Arquitetura do Vista Pay

O Vista Pay é um módulo TypeScript/PostgreSQL do Project Aline 001. A primeira implementação encaixa no monorepo e no Scheduling Core da Phase 01. Apenas conexões explicitamente habilitadas podem originar cobranças. Cada conexão vincula estabelecimento, provedor, ambiente, carteira, referência privada de credencial e cliente sintético quando aplicável.

```mermaid
flowchart LR
    C["Sessão e capacidade da reserva"] --> API["API pública Vista Pay"]
    API --> DB["Intenção e Outbox transacional"]
    W["Worker com vista_pay"] --> DB
    W --> P["Adaptador simulado ou Asaas Sandbox"]
    P --> I["Webhook Inbox"]
    I --> DB
    W --> V["Observação verificada"]
    V --> T["Ledger, conciliação e agenda na mesma transação"]
```

| Fronteira | Implementação |
|---|---|
| Identidade pública | O endpoint exige token de gestão, sessão emitida e vigente, mesmo canal e o vínculo original da retenção. O preço, sinal, moeda e prazo vêm do snapshot do servidor. |
| Outbox financeira | `pay_job` persiste com a intenção, inbox ou pedido de estorno. Reutiliza o padrão de lease do worker, com recuperação por expiração, `FOR UPDATE SKIP LOCKED`, validação do token ao persistir e retentativa limitada por backoff. |
| Transporte | `PaymentProvider` normaliza conta, cobrança, QR, referência, cancelamento e estorno. Rede ocorre entre duas operações locais curtas. |
| Conta do recebedor | O worker valida a carteira autenticada do gateway e o snapshot da intenção antes de emitir ou inspecionar. A base impede a mesma carteira no mesmo ambiente em duas conexões. |
| Fronteira financeira | Processo separado `npm run dev:pay` e role `vista_pay`. Só executa `pay_claim` e `pay_finish` no schema privado. API e worker comum carecem desses grants. Nem a credencial financeira tem UPDATE em `appointment` ou EXECUTE no comando direto de confirmação. |
| Aplicação | O fluxo financeiro bloqueia agenda, agendamento e intenção, valida prova normalizada e usa o comando existente de confirmação sob o contexto transacional aprovado. A inclusão no ledger, histórico da agenda, auditoria e evento correspondente ocorre no mesmo commit. |
| Operação | Leitura de finanças e estorno usam os direitos existentes do estabelecimento. A API de detalhe e a fila paginada de divergências usam RLS forçado e validações server-side de produto, vínculo e permissão. |

O frontend Optical, as galerias e o agendamento público visual permanecem no estado da Phase 01. A próxima jornada visual pode consumir os endpoints existentes sem acoplar slots ou pagamentos ao layout.

## Superfícies locais

- `POST /api/public/v1/payments/request` e `.../view` recebem `{ token }` e header `x-booking-session`. Criação responde 202 com a intenção e repetições recuperam a mesma intenção da retenção. Consulta retorna estado, estado da reserva, prazo, centavos, ambiente e instruções Pix somente enquanto disponíveis.
- `POST /api/webhooks/asaas/:connection` recebe autenticação e envelope mínimo. O host resolve o estabelecimento pela conexão cadastrada.
- `GET /api/organizations/:organizationId/vista-pay`, `.../reviews` e `.../intents/:intentId` oferecem resumo, divergências e movimentos do ledger. As listas têm página de até 50 com cursor `before` e `id`.
- `POST /api/organizations/:organizationId/vista-pay/intents/:intentId/refunds` recebe `requestKey`, `amountCents` e `reason`. Exige `finance.adjust` no tenant e retorna o pedido assíncrono.

[Contrato do gateway](../../../packages/foundation/src/pay-provider.ts) · [Processador](../../../packages/foundation/src/pay-worker.ts) · [Interface HTTP](../../../apps/api/src/pay.ts)
