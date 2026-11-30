# Handoff — V1.2 Aurora em implementação

Data: 30/11/2026. Branch: release/v1.2-aurora. A diretiva integral está em V1.2_AURORA_DIRECTIVE.md e não substitui MASTER_PROMPT.md/APPROVED_ENGINEERING_PLAN.md. Leia V1.2_ACCEPTANCE.md, KNOWN_ISSUES.md e reports/v1.2-aurora/verification.md.

## Checkpoints

- 0342cb3: V1.1 preservada; tag visual-review-0342cb3 e branch v1.1-visual-renaissance.
- 9b74774: baseline, diagnóstico outbox, shell e agenda P0.
- f0b88ac: Light/Night/automática, tokens e comparação tipográfica.
- 84078fd: própria estação e conclusão guiada.
- 41a2b53: Vista Messenger.
- e883a2d: Pacientes Pro.
- a01d82a: hub OS, onboarding e revisão de corrida do envio.
- f68ff0d: convênios hierárquicos.
- Último lote financeiro: consultar git log -1 --oneline. Não confundir com release V1.2 concluída.

## Implementado nesta atualização

Shell clínico único, seletor pesquisável, conta e aparência; proteção contra abertura/resposta antiga de configurações sobre contexto novo. Semana agrupada, cronologia mobile, zoom/posição inicial diária. Indicadores outbox distinguem futuros/disponíveis/leases/falhos, apenas para operador (migration 0048).

Estação própria (?own=1 no servidor), início persistido, SSE com estado real, fila compacta, conclusão em três etapas e prévia de retorno clamped ao fim do mês. Recepção recebe recomendação real; não registrar dinheiro ao concluir.

Messenger extraído para messenger.tsx: histórico com scroll próprio, compositor persistente, busca de conversas, datas por fuso, paginação sem duplicar e cancelamento/gerações para impedir respostas na conversa/busca errada. Envio mantém chave de idempotência do backend. Não há presença ou recibo fictício.

## Verificação mais recente

- 38 testes unitários/integração: 35 PostgreSQL + 3 unitários; 25,08s. Financeiro com 253 obrigações, seis páginas, totais acima de 2^31, filtros e isolamento.
- 12 E2E em Edge: 56,0s; financeiro com 61 obrigações, recebimento após busca, totais completos e preparo na página 2. Mantidas jornadas de convênios, pacientes, Messenger, operação clínica e plataforma.
- 3 PWA: 13,3s; tema/persistência/contraste, SW e 9 larguras.
- Lint, typecheck, build e db:check passaram.
- Restauração já passou com 50 migrations, 63 tabelas FORCE RLS, 4 organizações, 30 pacientes, 206 agendamentos, 8 obrigações; migration 0049 incluída.
- npm audit: zero vulnerabilidades reportadas nesta consulta, sem alegação de segurança completa.

Galeria progressiva: reports/v1.2-aurora/index.html, 48 capturas, duas comparações reais e modal/filtro verificados em Edge. 34 capturas de Horizonte/Aurora usam 1440/390 CSS px e escala 2; 14 capturas E2E usam fixtures novas, escala 1. Não representam todas as 20 interfaces finais. Comparação tipográfica/ licença em accessibility/. Os ZIPs e a galeria V1.1 anteriores continuam untracked e devem ser preservados.

## Próxima tarefa específica

Pacientes Pro tem primeiro lote testado: tabela responsiva, páginas de 50, ordenação global no servidor, busca por contato e detalhe de cadastro/agendamentos. Convênio/retornos/financeiro do detalhe permanecem pendentes, sem abas vazias. Hub OS e onboarding dedicado também implementados no primeiro lote, com seleção customizada persistida. Convênios agora têm hierarquia operadora/plano/condições, busca, edição e prova de persistência. Financeiro agora tem paginação de 50, filtros e agregações completas no servidor, com migration 0049 e testes de mais de 200 registros. Próximo: retirar convite do rodapé operacional sem excluir papel invite-only e refinar lista de espera. Pendências dos demais lotes: refinamento artístico integral, configurações com proteção contra edição concorrente, jornada pública, administração separada, benchmarks reais, auditoria aprofundada e galeria/ZIP finais. Ver o aceite por lote; nada foi removido do escopo.

CreateInvitation ainda aparece no rodapé de todos os módulos; mover para navegação autorizada sem perder acesso de papel que convide mas não administre equipe. A agregação financeira filtra vencimento, não data de recebimento. A amostra exploratória é somente Horizonte/Vite local, sem benchmark de carga.

## Ambiente e retomada

Windows/PowerShell, Node 26 LTS, npm11, PostgreSQL18.7 em 127.0.0.1:55432. Cluster, credenciais, caixa de desenvolvimento e backups em %LOCALAPPDATA%/VistanologyOS/dev (fora de OneDrive). Não imprimir segredos. Somente dados sintéticos; sem deploy/push ou mensagens externas reais.

Comandos: npm run db:local; npm run db:migrate; npm test; npm run test:e2e; npm run test:pwa; npm run lint; npm run typecheck; npm run build; npm run db:check. Executar testes que usam vista_test/portas3001 e5173 em série. Não editar frontend enquanto E2E roda com Vite/HMR: uma execução foi invalidada assim e repetida sem alterações. Os testes geram alterações em reports/phase-10/11/12; restaurar somente essas imagens geradas, preservando originais.

Demonstração: API, worker e Vite em terminais distintos, com vista_dev. Captura densa: npx tsx scripts/aurora-verify-browser.ts. Tipografia: npx tsx scripts/aurora-typography.ts. Galeria: npx tsx scripts/aurora-gallery.ts. Senha sintética é lida do arquivo privado, nunca incluída nos artefatos.

Histórico de handoffs anteriores em development-log/2026-11-29-handoff-history.md. O Git e a documentação permanecem fonte de verdade; V1.2 ainda não pronta para homologação/produção.
