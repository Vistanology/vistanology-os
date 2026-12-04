# Roadmap e proposta da Phase 01

O [Project Nexus](nexus/CHECKPOINT.json) prepara o primeiro piloto WhatsApp no número de teste Meta, com vínculo por organização e apenas um destinatário autorizado. A jornada de sinais continua em ambiente sintético até a ordem financeira separada.

O [checkpoint Omega](omega/CHECKPOINT.json) acompanha as próximas entregas locais de agenda, recepção e homologação oficial. A ordem comercial permanece InfinitePay para Aline, alternativas por organização e Asaas Sandbox na trilha de referência.

## Etapas e critérios de passagem

| Fase | Escopo | Critério de passagem |
|---|---|---|
| 00 · Fundação | Preservação Optical, auditoria, arquitetura, integrações e baseline. | Dez documentos, evidência local repetível e commit só de documentação. |
| 01 · Scheduling Core | Política de procedimento, origem, janela e retenção transacional com dados sintéticos. | Concorrência, escopo, idempotência, expiração, cancelamento/reagendamento e regressão Aurora em PostgreSQL e Edge. |
| 02 · Vista Pay | Intenção separada, Asaas, webhook, verificação independente, ledger e conciliação. | Pix Sandbox, duplicatas, timeout, pagamentos tardios/divergentes, cancelamento, estorno e falhas concorrentes sem efeitos duplicados. |
| 03 · Vista Reception | Máquina de estados e FAQ para duas entradas simuladas, fila humana e painel funcional. | Dois adaptadores usando o mesmo domínio, takeover sem resposta concorrente do bot, escopo e continuidade ao reiniciar. |
| 04 · WhatsApp | Cloud API oficial, ativos de teste, webhook, template e handoff. | Jornada oficial de teste e entrega verificada, incluindo janela, opt-out, indisponibilidade e retomada. |
| 05 · Site | Página pública tematizada e embed homologado no site da Aline, mediante autorização. | Teclado, leitor de tela, mobile, fallback, mesmo inventário e Pix Sandbox. Disputa real de intervalo Web/WhatsApp conclui o Milestone 001. |
| 06 · Produção | Infraestrutura, dados autorizados, segurança, performance, suporte, recuperação e aceite. | Validação assistiva e da Aline, rotinas e restauração ensaiadas, contas aprovadas, evidências do marco e aprovação explícita para produção. |

Executar lint, typecheck, build, verificação de migrations e testes pertinentes por fase. Executar as suítes PostgreSQL/navegador com comandos npm em série. Registrar falhas e repetição de testes sem suprimir asserções. Cada checkpoint local registra commit, escopo, evidências, pendências e decisão de passagem.

## Proposta detalhada da Phase 01 — Scheduling Core

**Resultado esperado.** Uma política sintética habilitada por organização oferece horários reais e cria uma retenção única, ainda distinguível de aprovação manual. A operação pode ser chamada por um adaptador web e por um segundo chamador sintético, com os mesmos efeitos e sem precisar de Asaas ou Meta. A etapa termina antes de integrar provedores ou propagar a apresentação Optical.

1. **Congelar invariantes com uma tabela de decisões.** Relacionar disponibilidade, avaliação, sinal, prazo de retenção, aprovação e permissão com cada estado observado. Escolher a semântica de time zone, limites de duração/intervalos, inserção de cancelamento e expiração. Usar dados sintéticos quando a política da Aline estiver pendente. Identificar e registrar todos os leitores do status `pending` e as duas portas de escrita atuais.
2. **Evoluir schema e contratos.** Estender `clinic-schema.ts` e `health-schema.ts` de forma aditiva. Backfill de motivo para reservas pendentes existentes e defaults seguros. Incluir validações de preço/sinal e configuração de pausa, origem da reserva e política congelada. Atualizar a migration SQL em `packages/foundation/migrations/`, contexto transacional, grants, RLS, inventário, índices e as regras de expiração. Nenhuma credencial ou configuração da cliente na migration.
3. **Unificar a retenção e a mutação de agenda.** Usar `agenda.ts`, `public-booking.ts` e as funções SQL de slots. Incluir criação, leitura limitada, cancelamento, expiração e eventual mudança de intervalo com versão e idempotência. Decisões que exigem pagamento futuro ficam omissas das aprovações manuais. O caminho de confirmação de teste pode receber apenas transição interna sintética em testes para conferir disputa com expiração, sem endpoints de confirmação financeira expostos nesta fase.
4. **Preservar os entry points atuais.** Conservar o fluxo Aurora de reserva, compatibilidade de clientes públicos, regras de convênio, fila, dashboard, reports e cancelamento online. Ao adicionar uma trilha de hold, fazê-lo opt-in e visitar o comportamento em um estabelecimento não habilitado. Usar operadores sintéticos de clínica para verificar agenda e ajustes existentes. A base do frontend segue no Optical.
5. **Validar e revisar.** Executar a matriz abaixo com PostgreSQL real e testes de contrato públicos e autenticados. Exercitar reload, restart do worker, migração de registros existentes e restore. Medir consultas de inventário com intervalo/disputa representativos do laboratório Aurora. Guardar tempo e volume utilizados sem fixar SLO arbitrário de produção.

| Teste de aceite Phase 01 | Evidência esperada |
|---|---|
| Dois canais pedem o mesmo intervalo; recepção tenta ocupar a mesma vaga | Um vencedor, respostas em conflito com nova consulta, uma linha de ocupação e audit trail. Disputar também folga e profissional compartilhado entre clínicas. |
| Mesma chave, retransmissão após timeout e payload alterado | Um resultado recuperável para repetição idêntica, conflito para payload alterado e recuperação após commit sem efeito duplicado. |
| Expirar contra outra retenção, cancelar contra confirmação sintética e reiniciar worker | Transição única, intervalo liberado ou conservado conforme o estado final, filas idempotentes e ausência de dupla notificação. |
| Dados antigos e instalação nova | Migrations em base com histórico e base isolada nova, reservas antigas preservadas e fallback compatível para serviços sem política adicional. |
| Preço, percentual, avaliação, fuso e horários especiais | Validação de centavos e arredondamento, preço indisponível, sinal zero, mudança de configuração concorrente, prazo por relógio do banco, folga/exceção e vedação do procedimento sem avaliação liberada. |
| Isolamento e segurança | Sem acesso cruzado por tenant/cargo, token sem escopo ou função sem privilégio. Leitura pública limitada e backpressure contra retenções em massa. |
| Janela e reagendamento | Falha concorrente mantém vaga original, janela de cancelamento/reagendamento respeitada, histórico e auditoria com origem verificável. |

## Bloqueadores e decisões de calendário

Phase 01 é viável com a base local e dados sintéticos. A homologação da clínica depende do catálogo e políticas da Aline, da aprovação de testes assistivos e do aceite visual do fundador. Provedores exigem autorização para configurar contas e expor webhooks, aprovação da conta Asaas/chave de recebimento, elegibilidade e autorização Meta, App Review e ativos do site para os testes. Nenhum desses itens foi assumido como concluído. As fases 01 a 06 aguardam revisão da Phase 00 e continuam vinculadas à ordem de avaliação do produto Aurora quando houver alteração visual.

## Atualização de prioridade comercial

InfinitePay é o primeiro checkout comercial da Aline. Asaas continua como opção e Sandbox de referência. Acompanhe [os lotes financeiros](infinitepay/CHECKPOINT.json) e [a verificação no Asaas](asaas-sandbox/verification.md).
