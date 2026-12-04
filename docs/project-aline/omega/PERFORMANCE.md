# Performance Omega

O Edge local abriu a agenda em dez larguras entre 320 e 1.920 px. O LCP ficou entre 152 e 244 ms, CLS máximo de 0,0056, heap aproximado entre 6,56 e 7,76 MiB e zero tarefas longas nessa amostra de abertura. Nenhuma largura apresentou rolagem horizontal. No Infinity, o LCP observado ficava entre 172 e 540 ms e o heap aproximado entre 6 e 7 MiB. Variação entre execuções e aquecimento do cache afetam a comparação.

Com CPU 4× mais lenta, 150 ms de latência adicionada e 1,6 Mbps de download, a abertura do **artefato compilado** em iPhone 14 emulado registrou LCP de 1,04 s e duas tarefas longas. A mesma limitação no **servidor Vite de desenvolvimento**, que entrega os módulos sem agrupar, registrou 19,58 s e três tarefas longas. O maior evento observado ao abrir o catálogo no desenvolvimento foi 48 ms. A execução compilada mediu só a abertura. Os números de laboratório não representam latência pública ou INP de campo.

O JavaScript inicial compilado ficou em 74,21 kB gzip. O Infinity registrou 75,12 kB para a demonstração. O painel autenticado agora carrega em arquivo separado de 6,63 kB gzip. O build institucional Optical manteve os mesmos nomes e tamanhos de saída.

| Operação em loopback | Infinity | Omega |
| --- | ---: | ---: |
| Abrir conversa | 82,92 ms | 106,15 ms |
| Criar pré-reserva e intenção | 49,98 ms | 58,81 ms |
| Aplicar recebimento sintético | 39,98 ms | 44,99 ms |
| Projetar reserva confirmada | 4,41 ms | 5,52 ms |
| RSS aproximado ao final | 197 MiB | 204 MiB |

Cada operação principal tem uma amostra com Fastify inject, worker sintético e PostgreSQL local. A comparação serve para diagnóstico. Dez leituras do catálogo variaram de 1,77 a 14,26 ms, e dez buscas de horários de 2,42 a 21,99 ms. Para estimar percentis e contenção sob carga, será necessário testar com volumes representativos.

[Medições do navegador](../../../reports/project-aline-omega/browser-metrics.json) · [Medições do domínio](../../../reports/project-aline-omega/domain-metrics.json) · [Referência Infinity](../infinity/PERFORMANCE.md)
