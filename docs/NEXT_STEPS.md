# Próxima tarefa — Aurora

Próximo: retirar CreateInvitation do rodapé de todas as telas e criar destino autorizado, incluindo papéis que convidam mas não administram equipe. Depois refinar lista de espera: atual/desejado, ofertas, expiração e manutenção explícita da consulta garantida; preservar disputa transacional e testes reais.

Financeiro já corrigido: migration 0049, páginas de 50, filtros e totais completos no servidor. Integração com 253 obrigações e soma acima de 2^31; E2E com 61, recebimento em obrigação antiga e preparo na página 2. Detalhes em development-log/2026-11-30-aurora-finance.md.

Continuam na diretiva: detalhe ampliado de pacientes/edição concorrente, configurações categorizadas com concorrência protegida, jornada pública, shell global, refinamento artístico integral, benchmarks reais, auditoria profunda, revisão visual completa e ZIP final. Leia V1.2_ACCEPTANCE.md; não declarar Aurora concluída.

Última suíte: 38 unitários/integração, 12 E2E, 3 PWA; lint/typecheck/build/db:check passaram. Restauração real com 50 migrations e 63 tabelas FORCE RLS. Galeria progressiva com 48 capturas e duas comparações reais. Checkpoint em git log -1 --oneline.

Para continuar: npm run db:local e npm run db:migrate. Execute testes que usam vista_test/3001/5173 em série. Não alterar frontend durante testes/capturas com Vite/HMR. Para demonstração, API/worker/Vite em vista_dev; segredos e bancos fora de OneDrive. Sem deploy/push público.
