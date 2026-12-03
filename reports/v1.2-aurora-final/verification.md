# Aurora Finalization — verificação progressiva

Estado: em implementação, não Release Candidate. Origem:2fffa6e, HEAD inicial59798d9. Diretivas anteriores e nova ordem continuam válidas.

## FIN-A — experiência pública

42 testes unitários/integração passaram em48,14s;24 E2E em2,8min;8 regressões públicas/clínicas reforçadas em2,0min;3 PWA em16,3s. Lint, typecheck, build e db:check passaram. Restauração real passou com51 migrations e63 tabelas FORCE RLS, sem alterar contagens da base demonstrativa principal.

Percursos reais: particular, convênio pendente, profissional/horário, persistência, presença, aprovação pela clínica, espera/antecipação, cancelamento; dois anônimos disputam a vaga. Replays recuperam gravação após perder a resposta e após desativar publicação. Erros429 durante recuperação preservam a mesma tentativa. Troca de profissional/token descarta respostas antigas. Nenhuma resposta de API foi fabricada nos testes.

As imagens public-*.png são evidência focada de fixtures sintéticas novas em vista_test, escala1. Não substituem a matriz visual definitiva nem comparações com a Horizonte. Galeria completa e ZIP final serão gerados apenas no fechamento.

Detalhes, falhas intermediárias e limites: docs/development-log/2026-11-30-aurora-final-public.md. WhatsApp continua simulado, sem alegação de posse verificada de telefone ou envio real.

## Metodologia de rastreabilidade

requirements-methodology.json leu2242 linhas de origem, não2242 funcionalidades. Há2035 linhas MP e207 ORD. A contagem anterior de387 Planejado/8 Testado na fundação era apenasMP; o total comORD é588/14. Existem134 grupos de descrições repetidas, candidatos a conciliação, e48 linhas da seção explicitamente futura. Nenhum estado histórico foi modificado. A matriz de aceite objetiva governa o fechamento, com evidência por entrega.

## Pendências

FIN-F a FIN-J, incluindo segurança independente, benchmarks representativos, acessibilidade ampliada e aceite final. Homologação e produção seguem como etapas posteriores.

## FIN-B — Pacientes

Ficha real e edição concorrente entregues.44 unitários/integração (44,80s),28 E2E (2,5min),3 PWA (16,0s); lint/typecheck/build/db:check e restore52/63 passaram. Duas contas de recepção com cookies separados, rascunho/revisão, homônimos, permissões e páginas50+5 foram exercitados.8 imagens patients-*.png em desktop-light/mobile-light; fixtures sintéticas de vista_test, escala1, Edge. Inspeção visual encontrou e corrigiu comparação mobile sobreposta. Não é matriz final Light/Night. Log detalhado: docs/development-log/2026-11-30-aurora-final-patients.md.

## FIN-C — Configurações

Central por permissão, destinos canônicos, rascunho por categoria e consulta/revisão sem mesclagem automática.44 unitários/integração (47,70s),30 E2E (3,0min),3 PWA (16,4s);6 E2E focados finais (50,7s) e integração específica repetida (5,68s). Lint/typecheck/build/db:check e restore52/63 passaram.4 capturas settings-*.png Light desktop/mobile; comparação compacta com conferência integral expansível. Log: docs/development-log/2026-11-30-aurora-final-settings.md. Sem novos endpoints/tabelas/privilégios. FIN-D seguinte.

## FIN-D — Control Center, 02/12/2026

Falha 43/44 reproduzida isoladamente: a fixture chamava o agendador global no máximo oito vezes; o backlog de clínicas sintéticas anteriores fazia a competência recém-criada não ser selecionada. A fixture agora executa `build_monthly_report` para sua própria organização e competência, sem alterar produção nem reduzir asserções. Isolado e suíte completa: 44/44 passaram. O teste comercial existente foi reforçado com 403 para contas clínicas, visão agregada, filtros inválidos, total por organização, resultado vazio e auditoria.

30/30 E2E Edge desktop/mobile e 3/3 PWA passaram. Jornada comercial e Control Center focados repetidos: 2/2. Lint, typecheck, build, db:check e migrations em vista_dev/vista_test passaram. Restauração: 53 migrations, 63 tabelas FORCE RLS, 4 organizações, 30 pacientes, 213 agendamentos e 9 obrigações na cópia restaurada. Artefatos de fases anteriores regenerados pelos testes foram restaurados ao Git; ZIPs anteriores não foram alterados.

O worker estava ausente após reinício da sessão. `dev:local` agora mantém API, worker e web sob supervisão em primeiro plano; encerramento forçado do worker foi detectado e recuperado em três segundos. `dev:status` confirmou os três processos ativos e, após encerrar a supervisão, inativos. O modo supervisionado não envia Web Push externo. Leitura agregada de vista_dev após a prova: 133 futuros, 0 disponíveis, 0 atrasados e 0 falhas; nenhum evento futuro foi excluído ou marcado artificialmente. A supervisão exige reinício manual após reiniciar o Windows; não é serviço de produção.

Dezesseis capturas focadas: `desktop-light/control-{overview,organizations,events,products,contracts,payments,support,audit}.png` e `mobile-dark/control-{overview,organizations,events,products,contracts,payments,support,audit}.png`. Capturas de vista_test têm fixtures sintéticas acumuladas e fila própria sem o worker de desenvolvimento. A primeira imagem da visão geral foi detectada vazia por captura prematura; a jornada passou a aguardar indicadores carregados e as imagens foram refeitas. Auditoria de segurança FIN-I, benchmark FIN-H e aceite visual do fundador seguem pendentes. Aurora não é RC.

## FIN-E — Aurora Hub, 03/12/2026

Base 77b46ec, aprovada visualmente pelo fundador para avançar ao Hub. O polimento do Control Center está registrado em `docs/V1.2_VISUAL_AUDIT.md`.

O Hub reúne estabelecimentos e papéis, aplicativos autorizados, agenda pessoal, avisos recentes, convites e atividade da conta. A central de notificações agrega históricos por organização e categoria, em páginas de 30. As preferências e a marcação de leitura continuam nas operações da clínica. O histórico pessoal de convites apresenta os 100 aceitos ou expirados mais recentes.

As migrations 0053 e 0054 projetam somente metadados dos avisos recebidos e ações da própria conta, com verificação de vínculo, permissão e produto para dados clínicos. As consultas usam a identidade da sessão. A troca de clínica valida o acesso novamente e abre o módulo canônico. O PostgreSQL confirmou isolamento de destinatário, exclusão após revogação, acesso por identidade aos convites e aceite idempotente.

Lint, TypeScript, build e verificação de migrations passaram. Migrations aplicadas em vista_test e vista_dev. A restauração confirmou 55 migrations, 63 tabelas FORCE RLS, 4 organizações, 30 pacientes, 213 agendamentos e 9 obrigações. A suíte unitária e de integração passou 45/45.

A suíte Edge completa passou 34/34 antes da inclusão dos históricos. Na revisão final, 4/4 jornadas focadas passaram a 1440 px e 390 px com os históricos, a troca de contexto, as permissões e o aceite do convite. PWA passou 3/3 no build final. As tentativas de repetir a suíte completa com os históricos sofreram interrupções do servidor local durante disputa pelas portas do Playwright. A validação final de navegador foi a rodada focada, executada em série com PWA.

As 14 capturas `hub-*.png` em `desktop-light` e `mobile-dark` usam dados sintéticos de vista_test. A galeria final terá uma fotografia lógica única da base. Os avisos internos operam no ambiente local e as entregas externas permanecem fora desta validação.

## Entrada no FIN-F — regressão após históricos

`npm run test:e2e` sobre `febd159` completou 34/34 jornadas em 3,2 min no Microsoft Edge, 17 desktop e 17 mobile. Ambas as jornadas do Hub passaram nos dois tamanhos. O PostgreSQL local estava ativo. Nenhum servidor escutava em 3001 ou 5173 antes da execução, e não havia supervisor de desenvolvimento ativo. Nenhum processo precisou ser encerrado para a rodada.

O novo executor protege as suítes npm com uma reserva TCP exclusiva no loopback (35432) durante todo o uso de `vista_test`. Para Edge e PWA, verifica 3001 e 5173 antes da preparação do banco. Confirmada a recusa de ambas as condições em verificações separadas, sem encerrar os processos já ativos. As configurações do Playwright iniciam os servidores de teste diretamente e preservam a exigência de portas livres.

## FIN-F — polimento operacional

45/45 unitários e integração, 3/3 PWA, lint, typecheck, build e verificação de migrations aprovados. Restauração separada com 55 migrations e 63 tabelas FORCE RLS. Na rodada expandida passaram as 34 jornadas anteriores e falhou a nova fixture em dois tamanhos. Após corrigir a fixture e aguardar o conteúdo carregado nas capturas, as duas jornadas por cargos passaram. O percurso de onboarding e recepção corrigido também foi repetido com sucesso nos dois tamanhos. FIN-J repetirá tudo sobre o mesmo checkpoint.

A recepção oculta a fila anterior durante a troca de data, atualiza na reconexão e o dashboard descarta respostas antigas. A implantação ganhou indicador das seis etapas, foco no título e atalhos reais ao concluir. Oito evidências focadas em `fin-f-*.png`. Situações exercitadas, detalhes e falhas intermediárias em `docs/development-log/2026-12-03-aurora-fin-f.md`.

## FIN-G — acabamento visual

6/6 jornadas focadas Hub e Control Center e 3/3 PWA passaram após o polimento. Edge verificou dez larguras entre 320 e 2560 px. A prova PWA verificou foco no login e ausência de rolagem global na agenda, recepção, financeiro e Messenger. A jornada comercial criou uma organização sintética, confirmou a ativação, pesquisou o evento pelo nome da organização e revelou seu código técnico. Há duas capturas novas `fin-g-auditoria.png`.

Lint, tipos, build e db:check aprovados. O build passou a alertar para o JS principal de 500,85 kB minificado (136,29 kB gzip), registrado para avaliação em FIN-H. Teclado virtual físico e leitores de tela não foram medidos nesta rodada.

## FIN-H — laboratório de desempenho

API compilada, quatro volumes em bases exclusivas e 32 amostras por operação com quatro clientes. As duas rodadas registraram zero erros HTTP. O p95 da busca em 50 mil pacientes caiu de 11.197 ms para 36 ms após a migration 0055. A agenda semanal permaneceu acima de 1,6 s nessa carga exploratória. Os planos sob `vista_app` confirmaram os mesmos IDs e ordem. O JavaScript inicial do shell caiu de 500,85 para 273,72 kB com carregamento tardio do workspace.

Passaram 45/45 testes unitários e de integração, 3/3 PWA, lint, typecheck, build e `db:check`. Aplicação em vista_dev/vista_test e restauração em base separada com 56 migrations e 63 tabelas FORCE RLS. Resultados brutos, metodologia e limites em `performance/README.md`.

## FIN-I — revisão de engenharia

A regressão nova de SSE passou isolada, seguida de 46/46 testes da suíte unitária e de integração. A nova jornada de teclado passou em Edge desktop e mobile após a correção no seletor. Lint, typecheck, build, db:check e restauração ampliada passaram. O catálogo de PostgreSQL confirmou os privilégios esperados e 63 tabelas FORCE RLS. O worker supervisionado reiniciou após saída forçada e encerrou com os demais processos ao interromper o supervisor. Achados e cobertura em `security/README.md` e `accessibility/README.md`.

## FIN-J — regressão, demonstração e galeria

Em 03/12/2026, a primeira rodada integral passou em 36 de 38 jornadas. As duas falhas vinham da mesma busca de cartão no teste por cargos, após o polimento ter acrescentado Vista Saúde também aos aplicativos auxiliares. O teste passou a selecionar o cartão principal pelo início do nome acessível, mantendo as asserções e as permissões. Na repetição integral, 38/38 jornadas passaram em 3,7 min, com 19 desktop e 19 mobile no Microsoft Edge. A suíte unitária e de integração passou com 46 casos. A suíte PWA passou 3/3 em 16,2 s. Lint, typecheck, build e conferência de migrations passaram.

O comando `npm run db:demo` criou a Clínica Primeiro Dia para uma proprietária sintética verificada. A repetição manteve o cadastro. As capturas confirmaram acesso à primeira etapa do onboarding, à operação da Cali Saúde, à administração global e ao gerenciamento de uma reserva pública preparada uma vez para as quatro variantes. O histórico de atendimento anterior foi preservado e a galeria usou uma consulta sintética do dentista Davi. A demonstração em três perfis e o roteiro de cinco minutos detalham a preparação em `docs/GUIA_DO_FUNDADOR.md`.

`visual-matrix.json` registra 120 capturas, 30 superfícies em Light e Night, desktop 1440 × 900 e mobile 390 × 844 CSS px, escala 1. A galeria foi carregada como arquivo local no Edge. Ampliação, filtro por dispositivo, navegação de comparação e integridade dos PNGs passaram. Estados temporais de fila e histórico podem avançar durante a navegação. As quatro variantes usam a mesma reserva, atendimento e dados sintéticos de referência. A captura identifica o commit da aplicação exibida.

A restauração final em uma base separada preservou 5 organizações, 31 pacientes, 222 agendamentos, 12 obrigações, 15 vínculos, 5 direitos de produto, 14 avisos, 4 notificações de recepção, 187 eventos, 56 migrations e 63 tabelas FORCE RLS. O acesso da recepção ao próprio estabelecimento funcionou e o escopo cruzado e o contexto ausente retornaram vazio. A leitura de `vista_dev` registrou 125 futuros, zero prontos, zero atrasados e zero falhas. Dump e hash ficaram no ambiente privado.

Classificação do lote: demonstração local. Permanecem a revisão do fundador, o resultado atualizado de dependências e o alcance assistivo descrito nos relatórios. O pacote é portátil e contém somente dados de demonstração.

## RC Gate — demonstração local aprovada

A revisão das 120 imagens aprovou a demonstração local e encerrou o ciclo de redesign. O diff entre `af64b4f` e `7fa9456` está vazio em `apps/`, `packages/` e nos manifests npm. O commit posterior acrescentou preparação da demonstração, manutenção de testes e restauração, documentação e evidências. Esta rodada preservou o pacote original.

As provas de painel e fila profissional agora aguardam registros carregados e verificam que os indicadores de carregamento desapareceram. Reproduzimos 20 imagens, quatro de cada uma de cinco superfícies. Mantivemos as 100 demais com a procedência original por imagem. O financeiro mobile passou de 3.560 para 2.730 pixels nos dois temas. As permissões foram agrupadas por domínio. A auditoria clínica mostra descrições e mantém os códigos originais nos detalhes.

A consulta autorizada ao registro oficial do npm detectou `GHSA-ghv9-86vm-4v8m` na árvore de desenvolvimento. O override restrito ao ESLint resolve `cross-spawn@7.1.0`. A consulta repetida retornou zero avisos na árvore completa e na de produção. Dez credenciais sintéticas foram rotacionadas em `vista_dev` e 38 sessões anteriores revogadas. A senha anterior e uma sessão anterior foram rejeitadas. A autenticação nova funcionou. Consulte `security/README.md` para o escopo e os arquivos de auditoria.

A regressão final passou com 46/46 unitários e integração (44,56 s), 38/38 jornadas Edge (3,6 min) e 3/3 PWA (16,0 s). Lint, typecheck, build, `db:check` e migrations passaram. Os testes foram ajustados para o nome acessível nativo da agenda móvel, a abertura do menu de conta e a descrição humana da auditoria. A asserção do evento técnico continuou após abrir os detalhes. A restauração manteve 56 migrations, 63 tabelas FORCE RLS, 5 organizações, 31 pacientes, 222 agendamentos e 12 obrigações. As credenciais efetivas e o isolamento passaram. O worker reiniciou após a falha simulada, com 125 eventos futuros e zero prontos, atrasados ou com falha na leitura de verificação. Foram confirmados oito perfis clínicos e um administrador global do guia.

A varredura axe-core final registrou 48 verificações e zero ocorrências nas regras automatizadas selecionadas. Reflow, foco, teclado e movimento reduzido têm evidências locais. A revisão assistiva manual está no checklist.

O RC local permanece sujeito ao aceite pessoal e ao checklist assistivo manual. A demonstração usa modo simulado. O [checklist](../../docs/CHECKLIST_ACEITE_FUNDADOR.md) reúne a avaliação por cargo, Edge a 200%, leitor de tela e teclado virtual físico.
