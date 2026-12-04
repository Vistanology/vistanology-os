# Capacidades de provedores

| Provedor | Apresentação | Consulta e eventos | Devolução | Ambientes deste projeto |
| --- | --- | --- | --- | --- |
| InfinitePay | Checkout hospedado, Pix e cartão, pagamento único e expiração | Consulta independente e notificação sem assinatura | Externa e conciliada | Simulado local. Consulta comercial sem movimentação verificada |
| Asaas | Instrução Pix emitida pelo provedor | Consulta e webhook com token | API com validação Sandbox | Sandbox parcialmente homologado |
| Pix manual | Chave publicada pela clínica | Conferência autorizada em extrato | Externa e conciliada | Local |
| Simulador | Pix sintético no Vista Pay | Eventos e ledger locais | Cenário sintético | Local |

[Contrato InfinitePay](../infinitepay/official-api-contracts.md) · [Asaas Sandbox](../asaas-sandbox/verification.md)
