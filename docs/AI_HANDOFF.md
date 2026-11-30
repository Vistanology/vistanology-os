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
- 6137d5c: financeiro completo por seleção.
- 5ca500d: lista de espera e convites.
- 2fffa6efc53f7590a7716f39a79a1aae02d5c069: último commit funcional verificado, configurações categorizadas e proteção concorrente. HEAD pode incluir documentação posterior; consultar git log -1 --oneline. Não confundir com release V1.2 concluída.

## Implementado nesta atualização

Shell clínico único, seletor pesquisável, conta e aparência; proteção contra abertura/resposta antiga de configurações sobre contexto novo. Semana agrupada, cronologia mobile, zoom/posição inicial diária. Indicadores outbox distinguem futuros/disponíveis/leases/falhos, apenas para operador (migration 0048).

Estação própria (?own=1 no servidor), início persistido, SSE com estado real, fila compacta, conclusão em três etapas e prévia de retorno clamped ao fim do mês. Recepção recebe recomendação real; não registrar dinheiro ao concluir.

Messenger extraído para messenger.tsx: histórico com scroll próprio, compositor persistente, busca de conversas, datas por fuso, paginação sem duplicar e cancelamento/gerações para impedir respostas na conversa/busca errada. Envio mantém chave de idempotência do backend. Não há presença ou recibo fictício.

## Verificação mais recente

- 40 testes unitários/integração: 37 PostgreSQL + 3 unitários; 32,15s. Financeiro com 253 obrigações e espera com 61 entradas/111 agendamentos; paginação, filtros, histórico e isolamento.
- 18 E2E em Edge: 1,3m; financeiro com 61 obrigações, recebimento após busca, totais completos e preparo na página 2. Mantidas jornadas de convênios, pacientes, Messenger, operação clínica e plataforma. Novas jornadas de convite-only com revogação e lista de espera; duas regressões reforçadas de registro real passaram em 25,7s. Configurações usam dois editores, preservam o rascunho e validam categoria oculta/largura320; duas regressões reforçadas com resposta real retida passaram em 19,2s. Integração reforçada de configurações passou em 3,91s.
- 3 PWA: 13,5s; tema/persistência/contraste, SW e 9 larguras.
- Lint, typecheck, build e db:check passaram.
- Restauração já passou com 50 migrations, 63 tabelas FORCE RLS, 4 organizações, 30 pacientes, 206 agendamentos, 8 obrigações; migration 0049 incluída.
- npm audit: zero vulnerabilidades reportadas nesta consulta, sem alegação de segurança completa.

Galeria progressiva: reports/v1.2-aurora/index.html, 62 capturas, duas comparações reais e modal/filtro verificados em Edge. 42 capturas de Horizonte/Aurora usam 1440/390 CSS px e escala 2; 20 capturas E2E usam fixtures novas, escala 1. Não representam todas as 20 interfaces finais. Comparação tipográfica/ licença em accessibility/. Os ZIPs e a galeria V1.1 anteriores continuam untracked e devem ser preservados.

## Próxima tarefa específica

Pacientes Pro tem primeiro lote testado: tabela responsiva, páginas de 50, ordenação global no servidor, busca por contato e detalhe de cadastro/agendamentos. Convênio/retornos/financeiro do detalhe permanecem pendentes, sem abas vazias. Hub OS e onboarding dedicado também implementados no primeiro lote, com seleção customizada persistida. Convênios agora têm hierarquia operadora/plano/condições, busca, edição e prova de persistência. Financeiro agora tem paginação de 50, filtros e agregações completas no servidor, com migration 0049 e testes de mais de 200 registros. Convites agora têm destino autorizado independente de gestão de equipe. Espera tem páginas/busca no servidor, horários distintos, profissional autorizado, oferta e histórico/validade. Configurações agora têm quatro categorias de perfil e versão esperada obrigatória; conflito preserva o rascunho até recarga explícita. Próximo: jornada pública guiada. Pendências dos demais lotes: refinamento artístico integral, central ampla de configurações e proteção de outros cadastros, jornada pública, administração separada, benchmarks reais, auditoria aprofundada e galeria/ZIP finais. Ver o aceite por lote; nada foi removido do escopo.

CreateInvitation saiu do rodapé. Novas jornadas comprovam convite por papel sem team.manage e recusa após revogação. Na espera, offers mantém somente ofertas ativas; offerHistory traz encerradas sem token. O contador é estimativo, ancorado em serverNow; o PostgreSQL decide validade. Candidatos ao registro são os próximos 100 confirmados com indicador explícito de excedente. A agregação financeira filtra vencimento, não data de recebimento. A amostra exploratória é somente Horizonte/Vite local, sem benchmark de carga.

Configurações: GET devolve version; PUT exige expectedVersion. Versão é SHA256 do conteúdo autorizado e da organização, não autenticação. updateClinicProfile bloqueia agenda/linhas e compara antes de mutar; renameOrganization e saveOnboarding compartilham o bloqueio de agenda. Somente code stale_clinic_profile aciona recarga; outros409 mantêm seu motivo. Clientes antigos devem recarregar o frontend. Sem nova migration depois de 0049.

## Ambiente e retomada

Exportação verificável: reports/Vistanology-Aurora-checkpoint-2fffa6e.zip (59.176.896 bytes), com galeria HTML, PNGs individuais e CHECKPOINT.json. Metadados/SHA256 em reports/v1.2-aurora-package.json; 77 entradas, 63 PNGs incluindo tipografia. Treze arquivos textuais verificados sem correspondência com credenciais locais reais. ZIPs de exportação são artefatos untracked intencionais; preservar tanto esta exportação quanto a V1.1. Sem bloqueio externo atual; os critérios restantes exigem implementação e verificação, não autorização nova.

Windows/PowerShell, Node 26 LTS, npm11, PostgreSQL18.7 em 127.0.0.1:55432. Cluster, credenciais, caixa de desenvolvimento e backups em %LOCALAPPDATA%/VistanologyOS/dev (fora de OneDrive). Não imprimir segredos. Somente dados sintéticos; sem deploy/push ou mensagens externas reais.

Comandos: npm run db:local; npm run db:migrate; npm test; npm run test:e2e; npm run test:pwa; npm run lint; npm run typecheck; npm run build; npm run db:check. Executar testes que usam vista_test/portas3001 e5173 em série. Não editar frontend enquanto E2E roda com Vite/HMR: uma execução foi invalidada assim e repetida sem alterações. Os testes geram alterações em reports/phase-10/11/12; restaurar somente essas imagens geradas, preservando originais.

Demonstração: API, worker e Vite em terminais distintos, com vista_dev. Captura densa: npx tsx scripts/aurora-verify-browser.ts. Tipografia: npx tsx scripts/aurora-typography.ts. Galeria: npx tsx scripts/aurora-gallery.ts. Senha sintética é lida do arquivo privado, nunca incluída nos artefatos.

Histórico de handoffs anteriores em development-log/2026-11-29-handoff-history.md. O Git e a documentação permanecem fonte de verdade; V1.2 ainda não pronta para homologação/produção.
