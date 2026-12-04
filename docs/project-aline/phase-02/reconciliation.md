# Conciliação e recuperação

O Vista Pay mantém `pay_inbox`, `pay_job`, `pay_review` e o ledger no PostgreSQL. Eventos são deduplicados por conexão e ID. Dois eventos distintos podem produzir a mesma observação financeira, com idempotência adicional por intenção, cobrança e referência do movimento.

| Ocorrência | Resultado observável |
|---|---|
| Timeout após emissão | O estado muda para `submission_unknown` ou, se o lease foi perdido entre chamada e commit, o próximo processamento reconhece `issuing` e consulta pela referência. |
| Busca vazia ou múltipla | Acumula ocorrência auditável em revisão. No múltiplo, nenhuma cobrança nova é criada nem escolhida automaticamente. |
| Webhook ausente ou fora da ordem | O job da intenção consulta o estado independente. Uma notificação antiga não sobrescreve recebimento verificado. |
| Liquidação tardia ou vaga inelegível | Entrada rastreada como crédito. A agenda preserva o intervalo liberado e o novo ocupante. |
| Valor, método, referência ou conta incorretos | Revisão por motivo. Crédito verificável na conta e na cobrança esperadas pode ser registrado pelo valor recebido. Baixas manuais, modalidade incorreta e carteira alheia não são contabilizadas como Pix. |
| Cobrança desconhecida | Evento preservado e revisão ligada à conexão. O recebimento com referência identificada e vínculo ainda inconclusivo entra no ledger em revisão, sem selecionar uma cobrança principal. |
| Estorno pendente ou ambíguo | Consulta por marcador. A devolução só entra no ledger quando o estado do provedor é `DONE` com prova suficiente. |

A rotina tenta sincronizar em cerca de 45 s enquanto a retenção está ativa. Após a janela, consultas periódicas de cobranças conhecidas passam a intervalos maiores até seis horas. Falhas consecutivas usam backoff a partir de dezenas de segundos e limite de uma hora. A entrega por webhook antecipa esse ciclo. Os registros permanecem no banco para planejamento de volume e retenção.

A API administrativa oferece listas paginadas e detalhe da intenção com ledger, prazos e estornos. Conciliação futura de aproveitamento e exceções comerciais depende de decisão autorizada da cliente.
