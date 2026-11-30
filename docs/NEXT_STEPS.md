# Próxima tarefa — Aurora

Próximo: configurações por categorias com proteção contra edição concorrente. O formulário atual salva todo o perfil sem versão esperada. Inspecionar clinic-settings.ts e clinic-settings.tsx; manter autorização configure+rename, bloqueios da agenda e proteção de agendamentos futuros. Testar dois editores, conflito 409 sem perda silenciosa e recuperação explícita preservando o rascunho até recarregar.

Últimos lotes: financeiro (6137d5c) com páginas de 50 e totais da seleção completa; convites fora do rodapé com permissão independente de team.manage; espera com páginas/busca no servidor, horários distintos, profissional autorizado, ofertas/histórico e prazo autoritativo no PostgreSQL. Registro pela equipe foi conferido no banco, com consulta original intacta.

Continuam na diretiva: detalhe ampliado de pacientes/edição concorrente, jornada pública, shell global, refinamento artístico integral, benchmarks reais, auditoria profunda, revisão visual completa e ZIP final. Leia V1.2_ACCEPTANCE.md; não declarar Aurora concluída.

Últimas verificações: 39 unitários/integração, 16 E2E e duas regressões reforçadas de registro, 3 PWA; lint/typecheck/build/db:check passaram. Sem nova migration após 0049; restauração real passou com 50 migrations e 63 tabelas FORCE RLS. Galeria progressiva: 54 capturas, duas comparações reais. Checkpoint em git log -1 --oneline.

Para continuar: npm run db:local e npm run db:migrate. Execute testes de vista_test/3001/5173 em série. Não alterar frontend durante testes/capturas Vite/HMR. Demonstração usa vista_dev; bancos/segredos fora de OneDrive. Sem deploy/push público.
