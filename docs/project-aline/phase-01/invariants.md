# Phase 01 — Invariantes do agendamento

| Caso | Decisão |
|---|---|
| Política ausente | Operação Aurora preservada, inclusive convênio, aprovação e recepção. A ativação é por procedimento e estabelecimento. |
| Sem sinal ou sinal arredondado para zero | Reserva segue a aprovação operacional vigente. Termos registram zero centavo sem transação financeira. |
| Fixo | Centavos inteiros, máximo igual ao preço conhecido. Preço desconhecido exige autorização explícita na política para sinal positivo. |
| Percentual | 0 a 10.000 pontos-base, preço obrigatório. Multiplicar em inteiro de 64 bits e arredondar meio centavo para cima. |
| Avaliação ou automação desabilitada | Entrada pública exige atendimento humano. A equipe autorizada pode agendar após avaliação, sujeita à regra de sinal. |
| Sinal positivo | Particular em agenda pública com aprovação automática pode obter retenção. Aprovação manual da clínica ou convênio com sinal positivo exige revisão operacional futura. Nenhuma nova confirmação direta nesses casos, inclusive via API anterior ou recepção. |
| Pendência manual | Prazo de aprovação existente e cargo de agenda. Backfill para pendências antigas. |
| Retenção financeira | Prazo de 5 a 60 minutos e término estrito (agora >= prazo). A configuração sintética inicial é 15 minutos. |
| Cancelada ou expirada | Terminal. Cancelar novamente não repete efeitos. O worker recupera vencimentos via banco. |
| Alteração de horário | Token de gestão permite mover retenção ativa antes do novo início, com duração e buffer congelados e sem alongar o prazo. Em conflito mantém o horário original. |
| Origem | Web no adaptador HTTP, WhatsApp em chamador sintético confiável e administrativa no lançamento interno. A origem do payload público não tem efeito. |
| Política alterada | Nova criação revalida política sob os locks da agenda/serviço. O agendamento anterior mantém seus termos. |

Configuração exclusivamente sintética nesta etapa. A decisão sobre política comercial da Aline, conciliação, recebimento e estorno fica para a revisão de produto/Vista Pay.
