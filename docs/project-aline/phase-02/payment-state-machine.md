# Estados de pagamento e aplicação à reserva

`pay_intent` registra um pagamento pretendido por retenção. `appointment` continua responsável pela ocupação. A aplicação do crédito tem eixo separado com `unapplied`, `scheduled` e `review`.

| Estado da intenção | Entrada e comportamento |
|---|---|
| `requested` | A reserva ativa e a conexão habilitada autorizam persistir a intenção e um comando. O snapshot deriva do agendamento, não do payload. |
| `issuing` | O worker adquire o lease e persiste o início antes de qualquer POST. O identificador externo recuperado é persistido antes de buscar QR. |
| `submission_unknown` | Falha de transporte, recuperação de lease ou ausência inconclusiva. A referência permanece estável. Só leitura e busca pela referência podem recuperar a cobrança. |
| `payable` | Consulta da cobrança confirma Pix e valor esperado. O QR respeita a própria validade do provedor e é exibido enquanto a reserva permanece ativa. |
| `received` | A leitura verificada prova Pix recebido na carteira correta. O ledger contém o recebimento e a agenda confirmou quando ainda podia ocupar o intervalo. Estorno parcial confirmado mantém saldo recebido residual. |
| `expired`, `cancelled` | Prazo ou cancelamento de reserva, ou cobrança cancelada/expirada. QR ocultado. A inspeção de uma cobrança conhecida continua para reconhecer dinheiro tardio. |
| `failed` | Rejeição explícita ou desativação antes de iniciar emissão. O histórico permanece preservado. |
| `review` | Referência múltipla, recebimento divergente ou vaga inelegível. Dinheiro Pix verificado continua no ledger quando a cobrança e a conta são identificáveis. |
| `refund_pending`, `refunded` | Pedido autorizado e reservado no saldo, seguido de verificação independente. `refunded` indica zero saldo da cobrança principal. |

O trabalhador avalia `RECEIVED` + Pix + identificador da transação. `CONFIRMED` corresponde a liquidação pendente e fica fora da aplicação. Uma baixa manual com método `RECEIVED_IN_CASH` não gera recebimento Pix. Eventos antigos nunca regredem um recebimento ou estorno lançado. A confirmação usa o horário do PostgreSQL depois dos locks. A igualdade com o prazo conta como expiração.

O worker pode receber da API do provedor a data civil ou o instante preciso do pagamento. Ambos são armazenados somente quando o provedor os informa no respectivo formato. A hora de gravação local é separada. Se a confirmação efetiva chegar após o fim da reserva, inclusive quando a data ou instante sugerir que o pagamento ocorreu a tempo, o dinheiro é conciliado e a vaga permanece liberada ou já ocupada por outra pessoa.
