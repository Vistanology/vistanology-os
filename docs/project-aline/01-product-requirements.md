# Requisitos comerciais e critérios de aceite

A primeira implantação usa as mesmas regras do Vista Saúde para todos os estabelecimentos. Aline terá configuração própria de identidade, procedimentos, agenda, acesso da equipe e contas de integração. Os estados e indicadores do mockup comercial representam operações verificáveis.

| ID | Requisito | Critério observável |
|---|---|---|
| AL-01 | Publicar procedimentos por estabelecimento | Nome, descrição, duração, intervalos, preço total opcional, sinal fixo ou percentual, avaliação prévia e elegibilidade automática são geridos por pessoal autorizado. Valor calculado no servidor em centavos. |
| AL-02 | Oferecer disponibilidade real em ambos os canais | Site e WhatsApp exibem o mesmo inventário autorizado, respeitando fuso, profissional habilitado, expediente, bloqueios e folga. Cliente vê nova oferta quando perde uma disputa. |
| AL-03 | Pré-reservar atomicamente | Duas tentativas para o mesmo intervalo têm um único vencedor, inclusive via canais diferentes. Repetir a intenção original recupera a mesma reserva. Expirar devolve a vaga com transição rastreável. |
| AL-04 | Cobrar sinal Pix individual | Backend vincula valor e moeda aprovados à reserva e à conta recebedora do estabelecimento. Site e WhatsApp apresentam QR Code e Copia e Cola, validade da retenção e status real. |
| AL-05 | Confirmar após validar recebimento | Evento autenticado e transação verificada no provedor. Um recebimento gera no máximo uma confirmação, um lançamento e uma notificação por destinatário/operação. Comprovante enviado na conversa vai para orientação ou atendimento humano. |
| AL-06 | Administrar exceções | Pagamento tardio, duplicado, divergente, estorno e indisponibilidade do provedor têm estado operacional e resolução auditável. Conflito de reagendamento preserva o horário original. |
| AL-07 | Conversar nos dois canais | Catálogo e respostas administrativas aprovadas, consulta, reserva, Pix, confirmação, cancelamento e reagendamento. Pergunta fora do escopo ou avaliação prévia encaminha para humano. A origem fica rastreável. |
| AL-08 | Assumir atendimento | A proprietária abre uma fila autorizada e assume, responde e devolve a conversa. Enquanto humana, automações conversacionais ficam suspensas. Notificações de transações seguem a política do canal. |
| AL-09 | Operar no painel Optical | Agendamentos de hoje pela data local, sinais recebidos pelos pagamentos reconciliados no período, intenções realmente aguardando Pix e conversas atendidas pelo estado registrado. A Central mostra origem, ação pertinente, estado vazio e erro, sob permissões. |
| AL-10 | Respeitar privacidade e marca | Experiência pública com identidade da Aline, acesso por teclado e celular, coleta mínima, ausência de conteúdo clínico em desenvolvimento, registros auditáveis e limites para abuso. |
| AL-11 | Repetir a implantação comercial | Habilitar outra organização com configurações e ativos próprios. Dados, credenciais, filas, contagens e pagamentos ficam isolados por estabelecimento. |

## Definições que dependem da Aline

1. Lista de procedimentos e descrições aprovadas.
2. Duração, intervalo e profissional apto para cada procedimento.
3. Valor total, sinal, formato fixo ou percentual e arredondamento apresentado.
4. Expediente, pausas, feriados e exceções.
5. Procedimentos com avaliação obrigatória e como liberar o agendamento depois.
6. Prazos e condições de cancelamento, reagendamento, sinal e estorno.
7. Perguntas frequentes e respostas que podem ser automatizadas.
8. Pessoas, horários, prioridade e instruções para atendimento humano.
9. Titularidade e conta de recebimento, política de conciliação e responsáveis pela revisão.
10. Autorização de WhatsApp, titularidade do número e necessidade de manter o app WhatsApp Business.

Decisões propostas para a engenharia inicial: catálogo sintético, política de reserva configurável e desligada por padrão, contatos minimizados, sem perguntas clínicas automatizadas. Na ausência de preço total, um sinal percentual fica indisponível. Uma avaliação obrigatória cria encaminhamento administrativo e não emite Pix do procedimento final. Confirmar posteriormente com a Aline o prazo de retenção, as condições de aceite tardio e a responsabilidade por estornos.

## Milestone 001

Executar com número Meta de teste, conta recebedora e pagadora Asaas Sandbox e dados sintéticos. Começar no WhatsApp, avançar por consulta de disponibilidade, pré-reserva e Pix, pagar no Sandbox, refletir confirmação/recebimento no painel e verificar a indisponibilidade no site. Repetir iniciando pelo site e disparar disputa sincronizada pelo mesmo intervalo entre ambos os canais. Guardar correlações anonimizadas, horários, auditoria, prova de um único lançamento e confirmação, e capturas nas duas jornadas. Simular atraso, repetição e divergência antes de aprovar o marco.
