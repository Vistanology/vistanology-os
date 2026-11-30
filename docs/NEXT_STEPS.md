# Próxima tarefa — FIN-B

Implementar ficha administrativa completa de pacientes e controle concorrente do PATCH. Começar por patients.ts (domínio), API patients.ts e patients.tsx. Preservar busca/ordenação global/importação. Testar dois usuários de recepção distintos, conflito com rascunho preservado, autorização por seção e homônimos em clínicas diferentes.

O lote público FIN-A foi implementado/testado, com migration0050 e51 migrations totais. Evidências e falhas em development-log/2026-11-30-aurora-final-public.md e reports/v1.2-aurora-final/verification.md. Fonte vigente: V1.2_AURORA_FINALIZATION_ORDER.md; diretiva anterior integralmente válida.

Depois seguir FIN-C a FIN-J na ordem, sem encerrar após o primeiro lote. Não classificar RC com requisitos obrigatórios pendentes. Ver matriz V1.2_ACCEPTANCE.md. Galeria definitiva só no fechamento; por lote produzir evidências focadas.

Últimos resultados:42 unitários/integração,24 E2E completos,8 regressões públicas/clínicas reforçadas,3 PWA; lint/typecheck/build/db:check e restauração51/63 passaram. Esses números não equivalem a cobertura total.

Comandos em AI_HANDOFF.md. Suítes de vista_test e portas3001/5173 em série; frontend congelado durante navegador/HMR. Preservar relatórios/ZIPs antigos; restaurar suas imagens geradas automaticamente por testes legados. Próximo agente consulta git log -1 e continua a partir de FIN-B. Sem deploy, novas versões, dados reais ou mensagens externas.
