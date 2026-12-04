# Medições locais da jornada integrada

Amostra de 04/12/2026 no Windows com Fastify inject, PostgreSQL de loopback e o simulador Pix persistido. Ações repetidas tiveram dez execuções sequenciais. As demais tiveram uma execução. A amostra mede o cenário demonstrativo e não estima volume de produção.

| Operação | Observação |
| --- | ---: |
| Abrir conversa | 118,18 ms |
| Catálogo público, dez chamadas | 1,88–13,82 ms |
| Horários públicos, dez chamadas | 1,76–18,09 ms |
| Mensagem com catálogo | 11,72 ms |
| Criar pré-reserva e intenção de sinal | 42,93 ms |
| Worker emitir cobrança | 171,92 ms |
| Worker disponibilizar instruções Pix | 4,99 ms |
| Persistir recebimento simulado na Inbox | 10,98 ms |
| Worker registrar recebimento e aplicar agenda | 40,97 ms |
| Materializar aviso na conversa | 49,42 ms |
| Consultar estado confirmado | 4,48 ms |
| Memória RSS aproximada do processo do ensaio | 199 MiB inicial, 201 MiB final |

As filas usam leases e índices para selecionar trabalho. As chamadas externas ocorrem fora da transação de aplicação. Os testes exercitaram concorrência e resposta perdida em lote pequeno. A contenção sob carga sustentada, o perfil de memória de longa duração e a latência comercial de InfinitePay e Meta aguardam homologação. Os tempos de chamadas externas Asaas aparecem na [verificação Sandbox](asaas-sandbox/verification.md).
