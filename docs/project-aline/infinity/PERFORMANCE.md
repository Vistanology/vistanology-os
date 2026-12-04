# Performance

Baseline anterior para comparação compatível de Fastify e PostgreSQL de loopback: 42,93 ms para criar a retenção e a intenção, 40,97 ms para aplicar o recebimento sintético. A consulta independente comercial sem movimentação realizada nesta execução levou 316 ms. A medição externa inclui rede e provedor e não representa a latência da jornada completa.

A nova central consulta uma projeção leve em endpoint específico e carrega detalhes do pagamento sob demanda. A fila financeira mantém operações externas fora da transação. Despacho e consumo da autorização estão na mesma transação PostgreSQL. Avaliação de percentis em produção permanece fora da amostra local.

[Medição de referência](../performance-autonomous.md)

## Amostra local repetida

Mesmo roteiro sintético com Fastify inject e PostgreSQL de loopback, uma amostra por operação principal.

| Operação | Base | Infinity |
| --- | ---: | ---: |
| Abrir conversa | 118,18 ms | 82,92 ms |
| Pré-reserva e intenção | 42,93 ms | 49,98 ms |
| Aplicação do recebimento | 40,97 ms | 39,98 ms |
| Projeção da reserva confirmada | 4,48 ms | 4,41 ms |
| RSS aproximado no final | 201 MiB | 197 MiB |

Dez consultas do catálogo variaram de 1,33 a 13,08 ms e dez buscas de horários de 1,99 a 17,88 ms. Variações de amostras únicas não estabelecem tendência. O JavaScript da demonstração passou de 73,69 para 75,12 KiB gzip no relatório do Vite. O bundle Optical manteve os mesmos nomes de saída.

## Navegador

Edge local em dez larguras de 320 a 1.920 px. LCP entre 172 ms e 540 ms, CLS máximo 0,023, nenhuma tarefa longa ou rolagem horizontal na abertura. O conjunto de interações capturadas na jornada mobile teve duração de até 56 ms. Esse máximo de Event Timing descreve a amostra e não estabelece INP de campo. Heap aproximado entre 6 e 7 MiB.

[Capturas e amostra bruta](../../../reports/project-aline-infinity/README.md)
