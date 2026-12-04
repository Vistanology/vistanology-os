# Matriz dos 33 cenários

| Itens da diretiva | Evidência local |
|---|---|
| 1–3 | Emissão com QR simulado, duas requisições concorrentes e replay da intenção por reserva. Um POST e um ID externo. |
| 4–6 | Timeout antes e depois da criação, busca vazia, recuperação da única cobrança e reaproveitamento da referência persistida. |
| 7–11 | Webhook autenticado, token errado, duplicata do evento, eventos distintos sobre a mesma cobrança e observação antiga após recebimento. |
| 12–16 | Valor divergente reconhecido no ledger sem ocupar horário, carteira divergente, baixa em dinheiro, cobrança desconhecida e recebimento elegível confirmado. |
| 17–20 | Vencimento durante a consulta, vaga ocupada por segunda pessoa, dinheiro tardio, confirmação atrasada e cancelamento concorrente com recebimento. |
| 21–22 | Uma confirmação e um lançamento para a mesma cobrança sob verificações concorrentes. Duas cobranças realmente recebidas geram crédito separado em revisão. Uma cobrança sem vínculo definitivo também é registrada sem confirmar reserva. |
| 23–26 | Estorno parcial e do saldo restante, pedido repetido, resposta sem confirmação, verificação final, limite pelo saldo e saldo insuficiente no simulador. |
| 27–28 | Perda da lease após efeito no simulador antes de persistir e nova conexão do worker recuperando a cobrança pela referência. |
| 29–32 | Sessão de outra pessoa e revogação, grants efetivos dos papéis, leitura/estorno entre organizações recusados e conexão desabilitada sem cobrança. |
| 33 | Migração sobre os 222 agendamentos e digest idêntico de IDs, estados e horários. Regressão funcionou no conjunto legado. |

Os dez testes de integração usam PostgreSQL real com o gateway simulado e os três testes de contrato interceptam o transporte do adaptador Asaas. Os testes de navegador exercitam funcionalidades existentes. Homologação externa, entrega de webhook real e transferência Pix Sandbox dependem dos ativos autorizados.

[Integração](../../../tests/aline-pay.integration.test.ts) · [Contrato Asaas](../../../tests/asaas-sandbox.test.ts) · [Regressão](regression.md)
