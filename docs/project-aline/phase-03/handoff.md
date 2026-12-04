# Atendimento humano

A equipe lista conversas e lê o histórico dentro do estabelecimento autorizado. Assumir, enviar, retomar e resolver exigem `reception.view` e `appointment.manage`. A alteração bloqueia a mesma conversa que o motor automatizado. A pessoa que assumiu é responsável pela interação até retomar ou encerrar.

Mensagens da cliente continuam chegando durante o atendimento humano. O motor registra a entrada sem responder. A cliente vê a resposta da equipe na projeção da própria conversa. As transições são auditadas, e o comando de envio aceita repetição sem duplicar a mensagem.

`npm test -- tests/aline-reception.integration.test.ts` passou três cenários em PostgreSQL, incluindo atuação humana, isolamento e retomada.
