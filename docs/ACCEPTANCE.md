# Aceite local

| Cenário do documento fundador | Evidência executada |
|---|---|
| 1 · Autônomo | Ativação comercial, onboarding de proprietário profissional, serviço, paciente e agenda. |
| 2 · Clínica pequena | Cenário sintético com duas recepções, medicina, odontologia, fisioterapia e gerência. Gestão de cargo exercitada no Edge e revogação em PostgreSQL. |
| 3 · Múltiplas clínicas | A mesma identidade muda de estabelecimento sem levar o papel de proprietário. Os testes verificam isolamento na API e no PostgreSQL. |
| 4 · Recepção completa | Chegada, fila, SSE, início e conclusão com Postgres e Edge. |
| 5 · Retorno | Caso de três meses permanece pendente até confirmação da recepção. |
| 6 · Convênio | Elegibilidade é verificada na agenda. Atendimento, faturamento e recebimento são exercitados em integração independente. |
| 7 · Lista de espera | Liberação, oferta, troca e redistribuição da vaga passam pelo worker e pelo banco. |
| 8 · Concorrência | Somente um candidato consegue antecipar para o mesmo horário. |
| 9 · Aprovação | Solicitação e decisão da escala semanal. Duração, intervalo e ausência também passam pelo estado de proposta e revisão. |
| 10 · Segurança | Vínculo ativo, conexão reutilizada, segunda organização, permissões, RLS e restrições de chave composta. |
| 11 · Importação | CSV no Edge e CSV/XLSX em integração com duplicados, registros inválidos e fórmulas. |
| 12 · Relatórios | Fevereiro comum e bissexto, abril, dezembro e virada do ano. Versões e três exportações foram validadas. |
| 13 · Financeiro | Obrigação sem caixa, duas parcelas, deduplicação concorrente, ajuste e estorno. |
| 14 · WhatsApp simulado | Lembretes persistentes, entrega simulada, opt-in e confirmação de presença idempotente. |
| 15 · Comunicação isolada | Chat restrito a participantes, SSE autenticado e fila de push limitada a destinatário e sessão. Entrega externa de push ainda será homologada. |
| 16 · Mobile | Jornadas clínico-administrativa e comercial a 390 px. Revisão de navegador em nove larguras, com teclado e PWA. |

Os cenários combinam testes de integração e jornadas de navegador. A lista descreve a evidência por caso e permite identificar o nível de verificação. [Evidência integrada](../reports/phase-12/verification.md)

## Experiência V1.1

A jornada clínica foi repetida no Edge em 1440 e 390 px após a reconstrução. A agenda mantém confirmação transacional, mês, semana, dia, lista e ações em diálogo. A conclusão de atendimento conserva a solicitação de retorno pendente até decisão da recepção. O financeiro testa parcelas, histórico, fechamento por Escape e seleção por situação. A administração comercial mantém seleção e busca além do limite inicial, com teste de acesso indevido.

A evidência inclui 31 integrações PostgreSQL, PWA compilada, revisão em nove larguras, capturas integrais e comparação de tipografia. Consulte reports/v1.1-visual-renaissance/verification.md. O aceite comercial e a homologação assistiva e em dispositivos físicos continuam distintos da aprovação automatizada local.