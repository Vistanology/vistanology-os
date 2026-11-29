# V1.2 Aurora — em implementação (29/11/2026)

Branch release/v1.2-aurora; base 0342cb3 preservada. Checkpoints Aurora: 9b74774 (P0) e f0b88ac (aparências). Estação própria e retorno guiado já implementados; última verificação: 36 unitários/integração, 4 E2E, 3 PWA; lint/typecheck/build/migrations aprovados. Galeria progressiva index.html com 30 capturas, sem pretensão de release final. Primeiro lote implementa shell clínico compacto, seletor pesquisável, saudação, cancelamento de abertura obsoleta, grupos semanais, cronologia mobile, escala/posição diária e diagnóstico real da outbox. Messenger com proteção de respostas tardias também implementado; suíte atual: 36 unitários/integração, 6 E2E, 3 PWA. Consulte docs/V1.2_ACCEPTANCE.md e reports/v1.2-aurora/verification.md. V1.2 não concluída; hub artístico, módulos e auditoria aprofundada continuam pendentes.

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
