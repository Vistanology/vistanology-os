# Aceite do checkpoint Aurora

| Lote | Evidência | Situação |
|---|---|---|
| FIN-F | Polimento da recepção e do onboarding, jornadas por cargo e evidências focadas | Exercitado em Edge desktop e mobile |
| FIN-G | Hub e Control Center revistos em dez larguras | Polimento verificado em emulação |
| FIN-H | Quatro volumes PostgreSQL e duas rodadas compiladas. Busca, planos SQL e bundle comparados | Benchmark local executado com limites descritos em `performance/README.md` |
| FIN-I | RLS, contas de execução, Hub, SSE, recuperação, worker e acessibilidade por teclado | Provas locais nos cenários documentados |
| FIN-J | Regressões, matriz visual, cenário sintético e guia do fundador | Classificação parcial até a avaliação dos itens obrigatórios pendentes |
| RC Gate | Avisos oficiais de dependências, credencial sintética, correções visuais e revisão axe-core | Consulta completa e de produção com zero avisos após a correção. Credencial rotacionada. Aceite pessoal e verificações manuais de acessibilidade pendentes |

A classificação é **demonstração local aprovada da V1.2 Aurora**, com aceite de Release Candidate pelo fundador e validação assistiva manual pendentes. Consulte `verification.md` para os resultados do lote.

O pacote usa dados sintéticos. Os totais são de demonstração, com escopo descrito no relatório. A galeria registra uma reserva única e os mesmos fatos operacionais por cargo nos quatro perfis. Datas, fila e atividade de acesso podem variar durante a navegação.

| Estado | Escopo |
|---|---|
| Implementado | Aurora Hub, Vista Saúde, agendamento público, Control Center e ajustes pontuais do RC Gate |
| Testado localmente | Suítes PostgreSQL, Edge e PWA, monitoramento do worker, isolamento, restauração, axe-core e consulta de dependências |
| Simulado | Entregas externas no modo de demonstração. Pessoas, vínculos e dados de operação são sintéticos |
| Avaliação humana pendente | Aceite pessoal por cargo, leitor de tela, zoom real e teclado virtual em aparelho físico |
| Integração externa pendente | Entregas e integrações reais permanecem fora deste lote |
| Homologação pendente | Validação de implantação e revisão operacional em ambiente de homologação |
| Produção pendente | Infraestrutura, controles operacionais e autorização para operar com dados reais |
