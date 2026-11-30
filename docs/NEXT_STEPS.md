# Próxima tarefa — Aurora

Próximo: jornada de agendamento público guiada em apps/web/src/public-booking.tsx/public-experience.css. Substituir a sequência permanentemente exposta de selects por etapas reais de serviço/profissional, data/horário, dados e revisão, preservando catálogo/slots autorizados, publicação opt-in, limites, idempotência, aprovação, seguro contra reserva dupla e gestão por token. Não criar disponibilidade, sucesso ou aprovação fictícios. Cobrir mudança rápida de seleção, recusa de horário ocupado, mobile e ambas as aparências.

Último lote: configurações do perfil por Identidade, Contato, Agenda e Regras. GET fornece version; PUT exige expectedVersion. Bloqueios e comparação no servidor impedem edição obsoleta. Rascunho preservado até recarga explícita. Clientes antigos devem recarregar o aplicativo. Detalhes em development-log/2026-11-30-aurora-settings.md.

Já testados nesta continuação: financeiro com páginas e totais completos; espera com páginas/busca/ofertas/histórico e consulta original protegida; convites em destino autorizado independente de team.manage.

Continuam na diretiva: detalhe ampliado de pacientes/edição concorrente, central ampla de configurações com demais categorias autorizadas, shell global, refinamentos de agenda/recepção/retornos/convênios/financeiro, identidade artística integral, benchmarks reais em quatro volumes, auditoria profunda e matriz visual/ZIP finais. Leia V1.2_ACCEPTANCE.md; não declarar Aurora concluída.

Últimas verificações: 40 unitários/integração, 18 E2E e duas regressões reforçadas de configurações, 3 PWA; lint/typecheck/build/db:check passaram. npm audit atual com zero vulnerabilidades. Sem nova migration após 0049; restauração do mesmo esquema passou com 50 migrations e 63 tabelas FORCE RLS. Galeria progressiva: 62 capturas e duas comparações reais; não cobre ainda todas as 20 interfaces finais. Checkpoint funcional/empacotamento em reports/v1.2-aurora/CHECKPOINT.json quando presente; HEAD real em git log -1 --oneline.

Para continuar: npm run db:local e npm run db:migrate. API/Vite de demonstração ficam em 3001/5173 usando vista_dev; interromper apenas esses processos do projeto antes de testes. Execute suítes de vista_test/3001/5173 em série. Não alterar frontend durante testes/capturas Vite/HMR. Bancos/segredos fora de OneDrive. Sem deploy/push público.
