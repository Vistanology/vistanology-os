# Próxima tarefa — Aurora

Próximo: financeiro, com paginação e agregações por filtro antes de avançar. Convênios já têm primeiro lote hierárquico testado; depois concluir espera e demais critérios. Hub OS e onboarding dedicado já têm primeiro lote funcional testado. Pacientes Pro teve primeiro lote implementado e testado com 61 registros: tabela responsiva, páginas de 50, ordenação/busca no servidor, detalhe de cadastro/agendamentos e importação preservada. Detalhes financeiros/retornos/convênio e edição concorrente continuam pendentes.

Depois: convênios por operadora/plano, espera e financeiro com paginação/agregações de escopo declarado. financialDashboard ainda limita 200 registros; validar mais de 200 antes de aceitar.

Continuam na diretiva: refinamento artístico completo, configurações com edição concorrente protegida, jornada pública, shell global, benchmarks e auditoria profunda, revisão visual completa e ZIP final. Leia V1.2_ACCEPTANCE.md; não declarar Aurora finalizada.

Já verificados: shell/agenda, três aparências, própria estação/retorno guiado e Messenger com proteção de respostas tardias. Última suíte: 37 unitários/integração, 10 E2E, 3 PWA; lint/typecheck/build/db:check passaram. Checkpoint real em git log -1 --oneline.

Para continuar: npm run db:local e npm run db:migrate. Suítes de navegador exigem 3001/5173 livres e execução em série. Não alterar código durante a jornada com HMR. Para demonstração, usar API/worker/Vite em vista_dev; arquivos privados fora do OneDrive. Histórico anterior em development-log/2026-11-29-next-steps-history.md.
