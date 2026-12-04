# Medição local

Medições de 04/12/2026 em Windows, Node 26.13 e PostgreSQL 18.7 de loopback. O teste usa Fastify `inject` e um gateway simulado em memória. Os tempos deste cenário pequeno incluem espera de locks, consultas, serialização e a concorrência indicada, sem latência externa.

| Operação | Execução focada | Execução da suíte geral |
|---|---:|---:|
| Duas solicitações concorrentes para a mesma intenção | 134,05 ms | 81,40 ms |
| Dois workers disputando o comando de emissão | 68,19 ms | 67,43 ms |
| Ingresso de três notificações concorrentes, com duplicata | 143,56 ms | 39,47 ms |
| Aplicação e deduplicação com três workers concorrentes | 67,63 ms | 63,59 ms |
| Crescimento do cenário bem-sucedido | 3 envelopes e 1 movimento | 3 envelopes e 1 movimento |

Os números são tempos de lotes únicos medidos com relógio monotônico e não representam throughput sustentado ou percentis. A pausa artificial no gateway permite observar expiração e nova ocupação enquanto a chamada está em andamento. O teste de perda de lease verifica recuperação sem novo POST. Há índices de despacho, consulta por conexão e unicidade de movimento. A política de retenção da Inbox, a capacidade para alto volume e a latência externa precisam de medições de homologação.
