# Desempenho local do Scheduling Core

Medição de 03/12/2026 na execução focada aprovada. Windows, Node 26.13.0, PostgreSQL 18.7 em loopback e `vista_test` com 20.789 agendamentos sintéticos ao medir. Comando `npm test -- tests/aline-scheduling.integration.test.ts --disableConsoleIntercept`.

| Operação | Amostra | Tempo observado |
|---|---|---:|
| Disponibilidade pública | 12 consultas sequenciais pelo Fastify via `inject`, mesmo profissional/dia | Mediana 4,57 ms · máximo 30,54 ms |
| Criação de retenção | 12 requisições concorrentes, sessões emitidas antes da medição, mesmo estabelecimento, dois dias, slots distintos, 12/12 criações | 605,60 ms para o lote |
| Expiração | Um lote de 12 vencimentos sintéticos, chamado com a credencial do worker, com auditoria e histórico | 12,67 ms para o lote |

Medidas com relógio monotônico do Node. Incluem validação HTTP em processo nas duas primeiras linhas e chamadas PostgreSQL locais reais em todas. A criação inclui a serialização do lock de agenda do estabelecimento, a persistência de paciente, reserva e auditoria, e a leitura da projeção final. O ensaio de expiração prepara os prazos em fixture isolada antes de iniciar a amostra. O cenário tem carga sintética, amostra pequena e nenhum tráfego de rede externa. Esses números descrevem a rodada local.

A repetição de 04/12/2026, integrada à suíte completa com 21.755 agendamentos sintéticos, confirmou 12/12 criações e 12 expirações. Registrou mediana de 2,98 ms e máximo de 21,22 ms em disponibilidade, 387,28 ms no lote de criações e 4,83 ms no lote de expiração. O estado das bases e o cache variaram entre as rodadas.
