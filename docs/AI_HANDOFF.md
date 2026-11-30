# Handoff — Aurora Finalization

30/11/2026. Branch release/v1.2-aurora. Ler AGENTS.md, V1.2_AURORA_FINALIZATION_ORDER.md, V1.2_AURORA_DIRECTIVE.md, V1.2_ACCEPTANCE.md e reports/v1.2-aurora-final/verification.md. Estamos concluindo Aurora; não iniciar outra versão nem classificar RC ainda.

## Base preservada

0342cb3 (V1.1), checkpoints intermediários e ZIPs preservados. Último checkpoint funcional anterior:2fffa6e; HEAD inicial59798d9 só acrescentava documentação. Histórico completo do handoff anterior salvo em development-log/2026-11-30-handoff-before-finalization.md. Último commit real em git log -1 --oneline.

## Lote A entregue e verificado

public-wizard.tsx/public-ui.tsx/public-calendar.tsx: seis etapas, modalidades/plano/serviço/profissional elegíveis, calendário real, identificação em memória e revisão. Sem sidebar administrativa, conta permanente, preços internos ou alegação de WhatsApp real/verificado.

Migration0050: metadados públicos/políticas, dias disponíveis por mês e resumo de gerenciamento. Planos de profissionais/serviços inativos foram retirados do catálogo. Não relaxar EXECUTE/RLS. Esquema agora tem51 migrations e63 tabelas FORCE RLS.

bookPublic recupera gravação pelo token derivado, mesmo após despublicar. Corpo/chave permanecem imutáveis enquanto a resposta é incerta. Uma regressão com429 real falhou e foi corrigida; qualquer erro posterior mantém a tentativa pendente. Gerenciamento remonta por token/hash; resposta de token antigo não se aplica à reserva nova. Escrita ambígua exige atualizar estado, sem afirmar preservação de horário indevidamente.

## Últimas verificações

42 unitários/integração em48,14s;24 E2E em2,8min. Após revisão final,8 E2E públicos/clínicos reforçados em2,0min.3 PWA em16,3s; lint/typecheck/build/db:check passaram. Restore51/63 passou, com4 organizações,30 pacientes,206 agendamentos e8 obrigações da demonstração principal intactos. Log detalhado: development-log/2026-11-30-aurora-final-public.md.

Somente evidências focadas por lote em reports/v1.2-aurora-final. Não regenerar galeria integral agora. Galeria e ZIPs antigos são imutáveis; testes legados ainda geram imagens em reports/phase-10/11/12 e reports/v1.2-aurora; restaurar apenas esses artefatos gerados após a execução.

## Próxima tarefa específica — FIN-B

Pacientes: completar ficha administrativa e proteger PATCH contra edição concorrente. Inspecionar packages/foundation/src/patients.ts, apps/api/src/patients.ts, apps/web/src/patients.tsx e patientAppointments em agenda.ts. O PATCH atual sobrescreve sem expectedVersion. Reutilizar padrão de hash vinculado a org+paciente, leitura bloqueada e conflito codificado, preservando rascunho. Testar dois usuários recepcionistas distintos e troca de organização.

Ficha precisa cadastro/contato, próximos/histórico, retornos, convênios utilizados e financeiro somente com permissão. Não criar abas vazias fictícias ou prontuário. Dados devem vir de consultas restritas ao paciente+organização, com páginas onde necessário. Fonte financeira completa já existe, mas aceita só busca por nome; eventual navegação deve filtrar por ID para não misturar homônimos. Página atual de pacientes tem limite200; revisar para os volumes de benchmark futuros. Importação não deve ganhar sobrescrita silenciosa.

Depois: FIN-C configurações amplas, FIN-D administração independente, FIN-E Hub, FIN-F/G polimento, FIN-H carga isolada, FIN-I auditoria e FIN-J galeria/RC. Tudo continua obrigatório. Verificação de posse do telefone por provedor não existia na integração anterior: avisos são simulados, e a interface informa isso. Não marcar contato como verificado.

## Metodologia e ambiente

requirements-methodology.json separa2035 linhas MP e207 ORD; contagem antiga era sóMP. Linhas incluem títulos/instruções/futuro, não funcionalidades independentes.134 grupos de descrições repetidas são candidatos, não exclusões automáticas. Nenhum estado histórico foi alterado.

Windows/Node26/npm11/Edge/PostgreSQL18.7 loopback55432. Segredos, cluster e backups fora do OneDrive em %LOCALAPPDATA%/VistanologyOS/dev. Somente dados sintéticos; sem deploy, push ou mensagens reais. Sem bloqueio externo atual.

Comandos: npm run db:local; npm run db:migrate; npm test; npm run test:e2e; npm run test:pwa; npm run lint; npm run typecheck; npm run build; npm run db:check. Testes vista_test/3001/5173 em série. Não editar frontend durante testes Vite/HMR. API/worker/web de demonstração usam vista_dev; serviços de teste são encerrados pelo Playwright. Não imprimir credenciais nem incluir tokens nos artefatos.
