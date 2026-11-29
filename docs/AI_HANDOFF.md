# Handoff — V1.2 Aurora em implementação

Data: 29/11/2026. Branch: release/v1.2-aurora. A diretiva integral está em V1.2_AURORA_DIRECTIVE.md e não substitui MASTER_PROMPT.md/APPROVED_ENGINEERING_PLAN.md. Leia V1.2_ACCEPTANCE.md, KNOWN_ISSUES.md e reports/v1.2-aurora/verification.md.

## Checkpoints

- 0342cb3: V1.1 preservada; tag visual-review-0342cb3 e branch v1.1-visual-renaissance.
- 9b74774: baseline, diagnóstico outbox, shell e agenda P0.
- f0b88ac: Light/Night/automática, tokens e comparação tipográfica.
- 84078fd: própria estação e conclusão guiada.
- 41a2b53: Vista Messenger.
- e883a2d: Pacientes Pro.
- a01d82a: hub OS, onboarding e revisão de corrida do envio.
- Último lote convênios: consultar git log -1 --oneline. Não confundir com release V1.2 concluída.

## Implementado nesta atualização

Shell clínico único, seletor pesquisável, conta e aparência; proteção contra abertura/resposta antiga de configurações sobre contexto novo. Semana agrupada, cronologia mobile, zoom/posição inicial diária. Indicadores outbox distinguem futuros/disponíveis/leases/falhos, apenas para operador (migration 0048).

Estação própria (?own=1 no servidor), início persistido, SSE com estado real, fila compacta, conclusão em três etapas e prévia de retorno clamped ao fim do mês. Recepção recebe recomendação real; não registrar dinheiro ao concluir.

Messenger extraído para messenger.tsx: histórico com scroll próprio, compositor persistente, busca de conversas, datas por fuso, paginação sem duplicar e cancelamento/gerações para impedir respostas na conversa/busca errada. Envio mantém chave de idempotência do backend. Não há presença ou recibo fictício.

## Verificação mais recente

- 37 testes unitários/integração: 34 PostgreSQL + 3 unitários; 17,78s (último lote pacientes).
- 10 E2E em Edge: 45,1s; duas novas jornadas criam/editam convênio e conferem centavos no PostgreSQL; duas novas jornadas de pacientes com 61 registros; outras 2 jornadas atrasam uma resposta PostgreSQL real durante troca A→B, testam busca e envio em B, desktop/mobile.
- 3 PWA: 11,8s; tema/persistência/contraste, SW e 9 larguras.
- Lint, typecheck, build e db:check passaram.
- Restauração já passou com 49 migrations, 63 tabelas FORCE RLS, 4 organizações, 30 pacientes, 206 agendamentos, 8 obrigações; sem novas migrations depois disso.
- npm audit: zero vulnerabilidades reportadas nesta consulta, sem alegação de segurança completa.

Galeria progressiva: reports/v1.2-aurora/index.html, 42 capturas, duas comparações reais e modal/filtro verificados em Edge. 30 capturas de Horizonte/Aurora usam 1440/390 CSS px e escala 2; 12 capturas E2E usam fixtures novas, escala 1. Não representam todas as 20 interfaces finais. Comparação tipográfica/ licença em accessibility/. Os ZIPs e a galeria V1.1 anteriores continuam untracked e devem ser preservados.

## Próxima tarefa específica

Pacientes Pro tem primeiro lote testado: tabela responsiva, páginas de 50, ordenação global no servidor, busca por contato e detalhe de cadastro/agendamentos. Convênio/retornos/financeiro do detalhe permanecem pendentes, sem abas vazias. Hub OS e onboarding dedicado também implementados no primeiro lote, com seleção customizada persistida. Convênios agora têm hierarquia operadora/plano/condições, busca, edição e prova de persistência. Próximo: paginação e agregações financeiras; o limite 200 ainda precisa ser corrigido com teste de mais de 200 obrigações. Depois completar hierarquia de convênios, espera e escopo/agregação financeira. Pendências dos demais lotes: refinamento artístico integral, configurações com proteção contra edição concorrente, jornada pública, administração separada, benchmarks reais, auditoria aprofundada e galeria/ZIP finais. Ver o aceite por lote; nada foi removido do escopo.

Achado para próxima revisão: financialDashboard limita 200 obrigações sem paginação; a interface soma apenas registros exibidos, mas precisa paginação e escopo explícito para agregações. Criar testes com mais de 200. CreateInvitation ainda aparece no rodapé de todos os módulos; mover para navegação autorizada sem perder acesso de papel que convide mas não administre equipe.

## Ambiente e retomada

Windows/PowerShell, Node 26 LTS, npm11, PostgreSQL18.7 em 127.0.0.1:55432. Cluster, credenciais, caixa de desenvolvimento e backups em %LOCALAPPDATA%/VistanologyOS/dev (fora de OneDrive). Não imprimir segredos. Somente dados sintéticos; sem deploy/push ou mensagens externas reais.

Comandos: npm run db:local; npm run db:migrate; npm test; npm run test:e2e; npm run test:pwa; npm run lint; npm run typecheck; npm run build; npm run db:check. Executar testes que usam vista_test/portas3001 e5173 em série. Não editar frontend enquanto E2E roda com Vite/HMR: uma execução foi invalidada assim e repetida sem alterações. Os testes geram alterações em reports/phase-10/11/12; restaurar somente essas imagens geradas, preservando originais.

Demonstração: API, worker e Vite em terminais distintos, com vista_dev. Captura densa: npx tsx scripts/aurora-verify-browser.ts. Tipografia: npx tsx scripts/aurora-typography.ts. Galeria: npx tsx scripts/aurora-gallery.ts. Senha sintética é lida do arquivo privado, nunca incluída nos artefatos.

Histórico de handoffs anteriores em development-log/2026-11-29-handoff-history.md. O Git e a documentação permanecem fonte de verdade; V1.2 ainda não pronta para homologação/produção.
