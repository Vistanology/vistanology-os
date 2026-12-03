# Modelo de domínio proposto

## Agregados e invariantes

| Agregado | Base atual e extensão proposta |
|---|---|
| Estabelecimento e vínculo | Reutilizar `organization`, `membership`, papéis e contrato ativo. Habilitar recepção/conexão e cobrança por capacidade, com IDs externos únicos em ambiente e vínculo explícito com a organização. Credenciais ficam fora das configurações públicas. |
| Procedimento | Reutilizar `service` e `professional_service`. Estender descrição pública, política de avaliação, elegibilidade automática e sinal. Respeitar duração específica do profissional e configuração de expediente. A folga atual é de clínica. Para folga por procedimento, atualizar inventário e snapshot com fallback da clínica para serviços existentes. |
| Pessoa | Reutilizar `patient` após obter contato administrativo suficiente. Identidade de canal e pessoa são distintas. Um telefone compartilhado pode corresponder a mais de uma ficha. Vincular de forma verificável ou encaminhar revisão humana. |
| Reserva/agendamento | Reutilizar `appointment` como registro de ocupação, com origem e motivo explícito de pendência. Snapshot dos termos: procedimento, versão da política, duração/buffer, fuso, preço e sinal. Uma retenção por Pix usa a mesma exclusão GiST de agendamento já ocupado. |
| Intenção Pix e tentativa | Intenção por obrigação de sinal da reserva, com valor inteiro, moeda BRL, prazo e estado próprios. Tentativa contém provedor, conexão, referência de operação, ID externo e expiração informada. Uma nova tentativa requer decisão explícita de que a anterior é terminal ou segura para substituição. |
| Evento financeiro e ledger | Inbox única por conexão/evento e transação externa. Evidência de recebimento/estorno com valor bruto, informação de taxa ou líquido quando disponível, instante e conciliação. Projeção de obrigação/pagamento existente apenas após validar a classificação contábil de sinal e as permissões. |
| Conversa | `conversation`, identidades externas, mensagens normalizadas, status e responsável. Identidade deriva de conexão e remetente ou sessão web. Transferência bot→fila→humano→bot usa versão ou lock, trilha e capacidade de reatribuição. |

IDs de vínculo entre tabelas usam organização mais identificador, com FKs compostas e políticas RLS. Chave de idempotência é governada por organização, escopo da ação, credencial e hash normalizado da intenção. Mesmo conteúdo recupera o resultado. Reutilizar chave com conteúdo diferente gera conflito. Sinais modernos preservam a versão e o cálculo mesmo se o procedimento mudar. Percentual em pontos-base e arredondamento para centavo devem passar por uma política documentada e testes de extremos. Preço nulo exige regra explícita para sinal fixo. Preservar todas as reservas antigas e o significado de aprovação original.

## Estados e ordenação

| Domínio | Estados propostos e decisão |
|---|---|
| Agenda | `pending` com motivo `manual_approval` ou `payment_hold`, `confirmed`, `cancelled`, `expired`. Persistir um prazo próprio para a retenção e proteger a transição por motivo. Alterar inventário e expiração juntos. Cargo que aprova manualmente não pode converter a retenção Pix em confirmação automatizada. |
| Pagamento | `requested` → `issuing` → `payable` → `received`. Saídas incluem `submission_unknown`, `expired`, `cancelled`, `failed`, `review`, `refund_pending` e `refunded`, com estorno parcial registrado por montante. Eventos fora de ordem exigem comparação com o estado verificado do provedor. |
| Conversa | `automated` → `waiting_human` → `human_active` → `resolved`. Retomada explícita abre um estado permitido e impede comandos legados da automação. Status de entrega de mensagens é uma dimensão própria. |

A criação verifica a vaga dentro da transação e persiste a retenção usando o mesmo lock de agenda e a exclusão por profissional/intervalo do Aurora. Registrar intenção Pix e outbox atomicamente quando Phase 02 estiver habilitada. O commit é a fronteira após a qual o worker pode chamar o provedor. Revisar a ordenação já utilizada pelos caminhos existentes `agenda` → regra de expediente → ocupação profissional e desenhar uma ordem única para linhas de reserva e pagamento. O PostgreSQL decide disputas e os clamps de transição em relógio do banco evitam que a disponibilidade dependa do timestamp do navegador.

Ao verificar pagamento, bloquear o estado e confirmar apenas retenção ainda válida, valor exato, moeda e conta esperadas. Se a retenção já encerrou, registrar o crédito e abrir exceção para tratamento. Quando houver pagamento tempestivo com evento recebido após o encerramento, a política inicial também envia à revisão sem recuperar a vaga automaticamente. Se a vaga já foi usada, a única ação automática é registrar a exceção. Duplicatas do mesmo recebimento são deduplicadas. Um segundo crédito distinto é tratado como excedente. Estorno modifica o financeiro independentemente da agenda e aplica a política operacional de cancelamento ou reagendamento depois de decisão autorizada.

Na mudança de horário, reservar o novo intervalo e liberar o anterior como uma única transação. Antes de definir reaproveitamento do sinal ou diferença de preço, capturar a política da Aline. O caso de avaliação prévia abre atendimento humano e preserva a possibilidade de agendar o procedimento correspondente após liberação.

## Falhas e recuperação

A confirmação do provedor e o envio da notificação são operações assíncronas distintas. Gravar uma única transição auditada, uma referência de ledger e notificações deduplicadas na mesma transação. Se o processador cair após efeito externo e antes de gravar, consultar o estado externo pela correlação da tentativa antes de repetir. O painel precisa representar estado pendente, divergente, desconhecido e em revisão identificando a última ação sem expor dados de outras organizações.
