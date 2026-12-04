# Jornada integrada

A demonstração usa a agenda, o ledger, a Inbox e o worker do Vista Pay. O gateway simulado guarda cobrança e recebimento no PostgreSQL e permite verificar a intenção após reiniciar o worker. O botão de simulação registra um evento para reprocessamento. A confirmação do cliente lê o resultado persistido.

A equipe gerencia o paciente sintético pelo painel autorizado. O reagendamento de reserva com sinal usa comando específico e mantém valor e recebimento. O cancelamento financeiro exige `finance.adjust`, conserva o crédito e abre conciliação. O movimento tradicional da agenda continua exigindo confirmação e disponibilidade.

A confirmação gera um aviso persistido para a conversa web ou para a fila WhatsApp. A Outbox original também conserva o aviso de agenda para o estabelecimento. O WhatsApp envia apenas sob sua política de canal, consentimento, janela de atendimento e autorização. O atendimento humano preserva o histórico da cliente e silencia o motor.

A primeira passagem Edge identificou que as rotas genéricas barravam a alteração de uma reserva confirmada com sinal. O comando específico preserva a proteção e cobre o fluxo financeiro. A repetição passou em desktop e mobile, com recepção, sinal, confirmação, recebimento, atendimento humano, reagendamento e cancelamento. A suíte PostgreSQL também validou a confirmação persistida na conversa.
