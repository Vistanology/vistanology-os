# Estado da implementação

| Fase | Estado | Evidência |
|---|---|---|
| 00 · Planejamento e preservação | Verificada | Commit `0e91e24`, hash do anexo e matriz inicial. |
| 01 · Fundação | Implementada e testada localmente | PostgreSQL 18.7, sessão persistente, vínculos e permissões, entitlements, RLS, auditoria, outbox, worker e seeds. Nove testes de integração e duas jornadas no Edge. |
| 02 · Vistanology OS | Núcleo implementado e testado | Central, perfil, preferência, sessões, convites e troca de estabelecimento. Compromissos e notificações serão conectados pelos respectivos módulos. |
| 03 · Vista Saúde Core | Núcleo implementado e testado | Seis etapas retomáveis, visão da clínica, catálogo, atuação profissional do proprietário e mudança semanal com aprovação e histórico. Gestão completa da equipe, configurações amplas e indicadores dependentes de outros módulos seguem abertos. |
| 04 · Agenda e pacientes | Núcleo implementado e testado | Pacientes, histórico, importação CSV/XLSX, agenda em quatro vistas, bloqueios de dia, concorrência entre clínicas e elegibilidade administrativa de convênio. Arrastar e soltar, intervalos e exceções intradiárias seguem abertos. |
| 05 · Experiência pública | Implementada e testada localmente | Link opt-in, reserva manual ou automática, prazo útil, gerenciamento por credencial, presença e WhatsApp simulado. Verificação real de número e entrega externa são dependências de integração. |
| 06 · Lista de espera | Implementada e testada localmente | Prioridade cronológica ou simultânea, ofertas com validade, aceite único, reserva original protegida, redistribuição em cadeia e acesso pela reserva. |
| 07 · Recepção e retornos | Núcleo implementado e testado | Chegada, fila, ausência, atendimento, aviso persistente com SSE e solicitação de retorno confirmada pela recepção. Push depende da PWA. |
| 08 · Financeiro | Núcleo implementado e testado | Obrigações, recebimentos parciais, ajustes, estornos e faturamento manual de convênios. |
| 09 · Comunicação e gestão | Núcleo implementado e testado | Chat privado, central de avisos, compromissos próprios, auditoria e relatórios versionados com três exportações protegidas. |
| 10 · Administração Vistanology | Núcleo implementado e testado | Contratos independentes, limites, recursos, pagamentos de assinatura, suporte e recuperação autorizada durante suspensão. |
| 11 · PWA e refinamento | Implementada e testada localmente | Instalação, atualização, cache público, avisos offline e nove larguras. Web Push implementado com fila testada; entrega externa pendente de configuração e homologação. |
| 12 · Validação integrada | Em andamento | Lacunas funcionais, restauração e prontidão. |

A demonstração local cobre a fundação. A demonstração comercial do Vista Saúde, a homologação externa e a produção estão pendentes. E-mail de verificação e recuperação usa caixa local simulada.
