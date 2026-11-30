# Próxima tarefa — FIN-C

Concluir a central abrangente de configurações: preservar quatro categorias do perfil; adicionar entradas autorizadas para módulos canônicos (sem duplicar formulários), segurança pessoal e assinatura. Exibir rascunho por categoria e impedir descarte acidental nas novas entradas. Conflito deve permitir consultar versão atual e revisar sem descartar ou mesclar silenciosamente. Inspecionar clinic-settings.tsx, ClinicPanel e Workspace. Teste atual cobre somente recarregar descartando; ampliar o teste de duas abas e manter as verificações de conflito de expediente.

FIN-B entregue/testado: ficha administrativa, próximo atendimento, contatos, agendamentos/histórico/retornos/planos e financeiro por UUID. PATCH com expectedVersion, SELECT FOR UPDATE, monotonicidade e preferência de contato removida ao trocar telefone.44 unitários/integração,28 E2E,3 PWA; lint/types/build/db:check e restore52/63 passaram. Ver development-log/2026-11-30-aurora-final-patients.md. Último commit real: git log -1 --oneline.

Depois continuar FIN-D a FIN-J. A Aurora não está concluída e não é RC. Ordem integral V1.2_AURORA_FINALIZATION_ORDER.md. Evidência focada por lote; galeria completa somente no fechamento. Preservar checkpoints/ZIPs anteriores. Testes com vista_test/3001/5173 em série; frontend congelado durante E2E/PWA. Sem deploy, push, dados reais ou mensagens externas.
