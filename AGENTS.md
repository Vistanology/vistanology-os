# Vistanology OS

O fechamento FIN-F a FIN-J segue também [a diretiva de fechamento](docs/V1.2_AURORA_CLOSING_DIRECTIVE.md). Use os comandos npm das suítes locais para manter o bloqueio de `vista_test` e a verificação de portas.

Leia [o estado atual](docs/IMPLEMENTATION_STATUS.md), [a tarefa seguinte](docs/NEXT_STEPS.md) e [o handoff](docs/AI_HANDOFF.md) antes de alterar código. Consulte o documento fundador, o plano aprovado, a Ordem 001 e a matriz de rastreabilidade em `docs/`.

Use TypeScript estrito. Mantenha regras de domínio fora da interface. Verifique identidade, vínculo, permissão e produto no servidor. Repositórios de clínica usam transações com contexto explícito e RLS. Teste restrições de integridade no PostgreSQL real.

Ao fechar uma fase, rode lint, typecheck, build, migrations e os testes pertinentes. Revise os limites de acesso, concorrência e idempotência. Atualize os checkpoints com fatos observados e registre um commit local.

Use dados sintéticos. Guarde dados privados e segredos fora do OneDrive. Instalação fora do workspace, ações privilegiadas e atividades externas dependem de autorização.

V1.2 em implementação: leia docs/V1.2_AURORA_DIRECTIVE.md, docs/V1.2_ACCEPTANCE.md e reports/v1.2-aurora/verification.md. Preserve o checkpoint 0342cb3, a galeria anterior e seus ZIPs. Execute testes que usam vista_test/portas 3001 e 5173 em série. Nunca declare Aurora concluída só com o shell/agenda.

A ordem vigente é docs/V1.2_AURORA_FINALIZATION_ORDER.md, preservada integralmente. Finalize Aurora sem iniciar outra versão: público → pacientes → configurações → administração → Hub → polimento → performance → auditoria → RC. Registre evidências focadas por lote em reports/v1.2-aurora-final; regenere a galeria integral apenas no fechamento. Checkpoints anteriores e seus ZIPs são imutáveis. Requisitos obrigatórios pendentes impedem classificar RC local.

O fechamento FIN-F a FIN-J segue `docs/V1.2_AURORA_CLOSING_DIRECTIVE.md`. Use `docs/GUIA_DO_FUNDADOR.md` para a preparação demonstrativa aditiva. A classificação corrente e os resultados reproduzíveis estão em `reports/v1.2-aurora-final/CHECKPOINT.json`.
