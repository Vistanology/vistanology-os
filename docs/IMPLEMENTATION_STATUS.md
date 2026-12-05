> Project Aline 001. O Nexus validou localmente o piloto bidirecional com assinatura, escopo de teste e sinal simulado. A Graph confirmou a WABA vinculada ao número indicado e retornou saúde de envio `BLOCKED`. O [checkpoint Nexus](project-aline/nexus/CHECKPOINT.json) registra a divergência de titular do token e o modo `LIVE` informado pela Meta.

> Project Aline 001. A trilha Infinity Omega verificou a demonstração local de agenda, sinal e recepção. A homologação externa da Meta e da InfinitePay está pendente. Consulte o [checkpoint Omega](project-aline/omega/CHECKPOINT.json).

> Ajuste autorizado de frontend. A primeira integração do HTML Optical cobre a Central e o dashboard com os controles de navegação e aparência. Consulte a [galeria comparativa](../reports/aurora-optical/index.html). O aceite visual do fundador antecede a propagação para outros módulos.

> Ajuste autorizado de frontend. Laboratório Aero e arte da Central implementados como experiência de aparência local. O aceite do produto permanece sob avaliação pessoal.

> Estado vigente. A Aurora tem demonstração local aprovada. O RC Gate encerra correções técnicas pontuais e mantém o aceite pessoal e a revisão assistiva manual descritos no manifesto.

> Checkpoint 03/12/2026. FIN-J preparou a demonstração local, as quatro variantes de revisão visual e o pacote de evidências. Consulte o manifesto de checkpoint para o resultado das regressões e critérios pendentes de RC.

> Checkpoint 03/12/2026. FIN-I executado localmente e documentado com limites de acessibilidade assistiva e advisories. FIN-J concentra regressão, demonstração e entrega de evidências.

> Checkpoint 03/12/2026. FIN-H executou os quatro volumes em PostgreSQL isolado e comparou a nova política de leitura de pacientes. FIN-I segue com a verificação sistemática.

> Checkpoint 03/12/2026. FIN-F revisado localmente com regressão integral pós-históricos, correções na recepção e onboarding, validação em Edge por cargo e restauração PostgreSQL. Próxima fase FIN-G.

> Checkpoint 03/12/2026. FIN-E Aurora Hub implementado localmente após 77b46ec, com home pessoal, lançador autorizado, compromissos, notificações, convites e atividade da conta. Polimento do Control Center registrado após aprovação visual do fundador. Próxima fase FIN-F. Aurora segue em implementação.

> Checkpoint02/12/2026: FIN-D Control Center concluído localmente após 76e03b3. Fixture mensal corrigida sem mudar produção; integração44/44, E2E30/30, PWA3/3, lint/typecheck/build/db:check, migrations e restore passaram. Worker supervisionado e recuperação testada; vista_dev com133 lembretes futuros e0 atrasados. 16 capturas focadas Light/Night. Avaliação visual do fundador precede FIN-E Hub. Aurora sem RC; ver AI_HANDOFF e relatório final progressivo.

> Checkpoint30/11/2026: FIN-C implementado/testado localmente;44 unitários/integração,30 E2E,3 PWA,6 regressões finais; lint/types/build/db:check e restore52/63 aprovados. Próximo FIN-D. Aurora permanece parcial e não é RC.

> Checkpoint30/11/2026: FIN-A e FIN-B implementados/testados localmente. Último lote: ficha administrativa e concorrência; 44 unitários/integração,28 E2E,3 PWA, lint/types/build/migrations e restore52/63 passaram. Próxima tarefa FIN-C. Aurora continua parcial, sem RC; ver AI_HANDOFF.md.

# V1.2 Aurora — em implementação (30/11/2026)

## Project Aline 001

A [demonstração local](project-aline/phase-05/demo.md) integra agenda, Vista Pay, recepção e atendimento humano. InfinitePay é o checkout comercial prioritário e passou pelo transporte simulado. Asaas Sandbox foi verificado parcialmente, e o WhatsApp Cloud API passou pela camada local com transporte simulado. Consulte o [checkpoint](project-aline/CHECKPOINT.json) e o [relatório de execução](project-aline/AUTONOMOUS_EXECUTION.md).

Ordem vigente: V1.2_AURORA_FINALIZATION_ORDER.md. FIN-A possui jornada pública em seis etapas, gestão segura e novas regressões; próximo FIN-B (ficha de pacientes/concorrência). Ver reports/v1.2-aurora-final/verification.md:42 unitários/integração,24 E2E completos,8 reforçados,3 PWA; build/lint/typecheck/db:check e restauração51 migrations/63 FORCE RLS aprovados. Ainda não é RC. Os números abaixo registram checkpoints anteriores preservados.

Branch release/v1.2-aurora; V1.1 0342cb3 preservada. Checkpoints: 9b74774 (P0), f0b88ac (aparências), 84078fd (operação profissional), 41a2b53 (Messenger). Pacientes Pro com tabela, ordenação e páginas no servidor também implementado no primeiro lote. Hub com lançador/recents, símbolo original e onboarding dedicado com especialidades persistidas também verificados.

Última verificação: 40 unitários/integração, 18 E2E e 3 PWA; lint, typecheck, build e db:check passaram. Galeria progressiva com 62 capturas e duas comparações autênticas; não é galeria final. Diretiva ainda parcial: refinamento artístico integral, refinamentos de convênios/financeiro/espera, central ampla de configurações, público, administração, benchmarks e auditoria profunda pendentes. Detalhes em V1.2_ACCEPTANCE.md e reports/v1.2-aurora/verification.md.


---

# Estado da implementação

| Fase | Estado local | Evidência |
|---|---|---|
| 00 · Planejamento e preservação | Verificada | Master Prompt integral, plano aprovado, Ordem 001, decisões e rastreabilidade. |
| 01 · Fundação | Implementada e testada | PostgreSQL 18.7, identidade, sessões, vínculos, contratos, RLS, auditoria, outbox e worker. |
| 02 · Vistanology OS | Implementada e testada | Central pessoal, troca de contexto, perfil, preferências, sessões, convites, compromissos e avisos. |
| 03 · Vista Saúde Core | Implementada e testada | Onboarding retomável, equipe, cargos, especialidades, serviços, atuação profissional e revisões com histórico. |
| 04 · Agenda e pacientes | Implementada e testada | Cadastros, CSV/XLSX, calendário em quatro visões, reagendamento por formulário e por arraste, intervalos, ausências e ocupação entre clínicas. |
| 05 · Experiência pública | Implementada e testada com canal simulado | Publicação opt-in, reserva e aprovação, expiração, gerenciamento limitado e presença. |
| 06 · Lista de espera | Implementada e testada | Prioridade cronológica ou simultânea, escolha única, horário original protegido, vencimento e redistribuição. |
| 07 · Recepção e retornos | Implementada e testada | Check-in, fila, falta, atendimento, aviso por SSE e retorno confirmado pela recepção. |
| 08 · Financeiro | Implementada e testada | Obrigações, recebimentos parciais, ajustes, estornos e faturamento manual de convênios. |
| 09 · Comunicação e gestão | Implementada e testada | Chat por participante, central de avisos, auditoria, relatórios versionados e exportação PDF, XLSX e CSV. |
| 10 · Administração Vistanology | Implementada e testada | Contratos independentes, limites, recursos, pagamentos de assinatura, suporte e recuperação durante suspensão. |
| 11 · PWA e refinamento | Implementada e testada localmente | Instalação, atualização, recursos públicos em cache, nove larguras e Web Push opcional com fila testada. |
| 12 · Validação integrada | Verificada localmente | Suítes em PostgreSQL e Edge, cenário sintético, restauração e revisão da rastreabilidade. |

## Prontidão

| Entrega | Situação |
|---|---|
| Demonstração local | Disponível com duas organizações e dados sintéticos reproduzíveis. |
| Homologação | Pendente de validação dos provedores de e-mail e WhatsApp, entrega Web Push em dispositivos reais, acessibilidade assistiva e políticas do ambiente escolhido. |
| Produção | Depende da homologação, infraestrutura e procedimentos de operação e privacidade. |

Consulte [Aceite local](ACCEPTANCE.md), [Evidência integrada](../reports/phase-12/verification.md) e [Integrações](INTEGRATIONS.md).

## V1.1 Visual Renaissance

Reconstrução implementada e verificada localmente: central, marcas, shell por permissões, calendário temporal, recepção, financeiro, chat, módulos administrativos e página pública. Foram confirmados 31 testes PostgreSQL, quatro jornadas Edge e dois testes PWA, além das capturas em nove larguras. Consulte [o relatório V1.1](../reports/v1.1-visual-renaissance/verification.md), [o sistema visual](DESIGN_SYSTEM.md) e [a matriz complementar](V1.1_REQUIREMENTS_TRACEABILITY.md). Avaliação comercial do fundador, auditoria independente e homologação permanecem próximas etapas.
