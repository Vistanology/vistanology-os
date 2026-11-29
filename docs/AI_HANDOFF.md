# Continuidade Aurora — 29/11/2026

Trabalho atual na branch release/v1.2-aurora; não retornar a 0342cb3 nem substituir suas evidências. Diretiva integral em docs/V1.2_AURORA_DIRECTIVE.md. Lote inicial: shell clínico único, seletor, conta, saudação, proteção contra respostas obsoletas; semana agrupada, mobile cronológico e escala diária; migration 0048 diagnósticos agregados com guarda de operador. 35 testes (32 PG + 3 unitários), 4 E2E e 2 PWA passaram. Relatório corrente em reports/v1.2-aurora/verification.md. Galeria anterior e ZIP untracked preservados. Não adicionar indiscriminadamente ZIPs/imagens legadas ao Git.

Para verificar: npm run db:local; npm run db:migrate; npm test; npm run test:e2e; npm run test:pwa; npm run lint; npm run typecheck; npm run build; npm run db:check. Execute suítes de navegador em série, com portas 3001/5173 livres. Restauração: npm run db:verify-restore. Para captura densa: API e Vite com vista_dev nas portas usuais, npx tsx scripts/aurora-verify-browser.ts. Não usar VISTA_TEST nesse cenário. Scripts leem senha sintética do LOCALAPPDATA, não a imprimem.

Checkpoint P0 anterior: 9b74774. Aparências Light/Night/automática e tokens agora implementados; PWA tem 3 testes incluindo persistência, resposta ao sistema e contraste de oito pares por aparência. E2E 4 passaram em 48,5s. Comparação tipográfica em reports/v1.2-aurora/accessibility; manter Source Sans 3 como escolha revisável. Estação própria, fila compacta e conclusão em 3 etapas agora implementadas/testadas; query own=1 filtra no servidor. 36 testes unitários/integração, 4 E2E finais em 39,7s e 3 PWA passaram. E2E cobre Avisos→Finalizar e recomendação recebida pela recepção; prévia de meses comparada ao PostgreSQL. Galeria progressiva em reports/v1.2-aurora/index.html, 22 capturas e 2 pares reais, validada em Edge. Próximo trabalho: messenger (corrigir corrida na paginação/troca de conversa), pacientes e demais lotes; hub artístico, configurações, público, onboarding e benchmarks/auditoria final continuam pendentes. Não marcar release concluída com apenas o lote P0. Último checkpoint real: consultar git log -1 --oneline; base anterior 0342cb3.

---

# Continuidade

O commit documental `0e91e24` preserva o Master Prompt e a aprovação. Use `git log -1 --oneline` para identificar o checkpoint atual. Consulte a [Ordem 001](IMPLEMENTATION_ORDER_001.md), o [estado](IMPLEMENTATION_STATUS.md), a [matriz](REQUIREMENTS_TRACEABILITY.md) e os [próximos passos](NEXT_STEPS.md).

O Windows usa PostgreSQL oficial portátil 18.7 em `127.0.0.1:55432`. O README explica instalação, uso e testes. A fundação inclui login, recuperação, duas clínicas sintéticas, contexto transacional RLS e consumo persistente do evento de alteração de nome da organização. A suíte de nove integrações aplica as migrations em `vista_test`. O Playwright percorre autenticação e troca de clínica no Edge em 1440 e 390 px. Os resultados e screenshots estão em `reports/phase-01/`.

Falhas resolvidas nesta fase: concorrência dos clientes de teste com o limite de login e um esbuild transitivo em versão antiga. A instalação pelo lockfile passou com auditoria sem vulnerabilidades reportadas. O aviso de descontinuação do carregador legado do Drizzle Kit permanece.

O núcleo da fase 02 inclui perfil, preferências, sessões e convites. O aceite vincula o e-mail verificado e preserva a unicidade sob concorrência. Foram verificados onze testes em PostgreSQL e duas jornadas no Edge. [Evidência da fase 02](../reports/phase-02/verification.md)

O núcleo da fase 03 implementa onboarding em seis etapas, catálogo e aprovação de horário semanal. Quatorze testes de integração e duas jornadas no Edge foram verificados. [Evidência da fase 03](../reports/phase-03/verification.md)

A fase 04 tem pacientes, importação, convênios e agenda com ocupação protegida, inclusive para um profissional em clínicas distintas. A revisão de horários integra a verificação de ocupações futuras. Foram confirmados 17 testes de integração e duas jornadas no Edge. [Evidência da fase 04](../reports/phase-04/verification.md)

A experiência pública usa o mesmo inventário da agenda e protege reservas pendentes na restrição de sobreposição. O link opaco só revela a reserva correspondente. Cancelamento, reagendamento, presença e preferência de WhatsApp são escopos da credencial. O worker processa expirações e lembretes. Foram confirmados 18 testes de integração e duas jornadas no navegador. [Evidência da fase 05](../reports/phase-05/verification.md)

A lista de espera captura a liberação na transação e mantém a origem intacta até a troca. O worker distribui ofertas e o aceite gera uma nova oportunidade ao liberar o horário anterior. Foram verificados 20 testes de integração e duas jornadas no Edge. [Evidência da fase 06](../reports/phase-06/verification.md)

A fase 07 tem fluxo de recepção e retorno, com proteção em banco após check-in. Avisos são persistidos e emitidos por SSE com verificação contínua de vínculo. Foram verificados 21 testes de integração e duas jornadas no Edge. [Evidência da fase 07](../reports/phase-07/verification.md)

A fase 08 separa obrigação, recebimento, ajustes e estornos. O teste de recepção valida concorrência, parcelamento, desconto e estorno em PostgreSQL. [Evidência da fase 08](../reports/phase-08/verification.md)

A fase 09 passou por 23 integrações com PostgreSQL e duas jornadas no Edge. Inclui chat com RLS por participante, avisos pessoais, compromissos, relatórios fechados pelo trabalhador e exportações auditadas. [Evidência da fase 09](../reports/phase-09/verification.md)

A fase 10 foi verificada com 24 integrações e quatro jornadas no Edge. O operador gerencia contratos e suporte sem obter vínculo de clínica. O proprietário dispõe de exportação paginada mesmo com a operação suspensa. [Evidência da fase 10](../reports/phase-10/verification.md)

A fase 11 foi verificada com 25 integrações, quatro jornadas clínicas/comerciais e duas provas da PWA compilada no Edge. A fila de Push foi testada sem entrega externa. [Evidência da fase 11](../reports/phase-11/verification.md)

A fase 12 consolidou equipes, cargos, configurações, intervalos, exceções, duração profissional e fluxo de aprovação. As verificações mais recentes são 30 integrações, quatro jornadas Edge e duas provas da PWA. O PostgreSQL 18.7 foi restaurado com 45 migrations e a fronteira de RLS verificada. O último checkpoint de código tem o assunto 'feat: consolidate and validate Vista Saude V1 locally'. Consulte git log -1 --oneline para o identificador.

Para continuar, rode `npm run db:local`, `npm run db:migrate`, `npm run db:demo` e abra a [demonstração](DESMONSTRACAO.md). O [aceite local](ACCEPTANCE.md) e a [verificação](../reports/phase-12/verification.md) listam as evidências. Os canais externos, a conformidade operacional e a infraestrutura pertencem à homologação autorizada, sem uso de dados reais neste checkpoint.

V1.1 Visual Renaissance em andamento na branch v1.1-visual-renaissance. Referência v1-foundation preserva aad0387. Shell, painel, login, central e grade diária foram reconstruídos. A regressão de quatro jornadas e dois testes PWA passou após a mudança de navegação. Consulte docs/V1.1_VISUAL_RENAISSANCE.md para o trabalho restante. Capturas intermediárias em reports/v1.1-visual-renaissance/after.

## Checkpoint V1.1 · 27/11/2026

A reconstrução está implementada e verificada localmente. Último checkpoint anterior: 7c7f981. O commit que contém esta atualização pode ser identificado por git log -1 --oneline; assunto esperado: feat: consolidate Vista Saude visual renaissance and operational flows.

Última funcionalidade: agenda temporal e ações modais, financeiro lateral, recepção guiada, identidade pública, central pessoal e administração comercial com busca no servidor e abas. O cenário persistido demonstra vários profissionais, espera, atendimento, conclusão e recebimentos.

Últimas verificações: 31 integrações PostgreSQL passaram; quatro jornadas Edge passaram; os dois casos comerciais foram repetidos após as abas e passaram; os dois testes PWA passaram. Typecheck, lint, build, db:check e audit passaram (0 vulnerabilidades reportadas). Restauração com 48 migrations e 63 tabelas com RLS forçado confirmada. O script de captura verifica nove larguras nos módulos adicionais, fontes e ausência de erros de página.

Correções críticas: contexto e permissão na leitura de faixas; vínculos inativos fora do seletor; busca comercial além de 500 itens com seleção preservada. O teste de limite cria 502 organizações em uma transação revertida. Os testes clínicos agora usam identidades próprias, evitando a saturação diária da ocupação compartilhada sem apagar histórico ou relaxar constraints.

Evidência: reports/v1.1-visual-renaissance/index.html, verification.md, before, after, desktop, mobile e comparisons. Ordem integral em docs/V1.1_IMPLEMENTATION_ORDER.md; matriz em docs/V1.1_REQUIREMENTS_TRACEABILITY.md.

Não há bloqueio técnico identificado para a demonstração local. Permanecem pendentes avaliação comercial/artística do fundador, auditoria técnica independente, acessibilidade assistiva, dispositivos físicos e homologação de provedores e operação. Produção e deploy não foram autorizados nem executados. Não transformar dependências externas em recursos supostamente homologados.

Próxima tarefa específica: percorrer as comparações e a demonstração com os perfis autorizados, registrar o aceite visual do fundador e preparar a auditoria independente seguinte. Não reiniciar a fundação nem refazer o que está validado.

Comandos: npm run db:local; npm run db:migrate; npm run db:demo. API: npm run serve:api. Worker: npm run dev:worker. Web: npm run dev:web. Testes: npm test, npm run test:e2e e npm run test:pwa (portas 3001/5173 livres). Evidência: npx tsx scripts/capture-visual.ts e python scripts/compare-visual.py, com o ambiente de demonstração ativo. Segredos e backups permanecem no LOCALAPPDATA, fora do OneDrive.