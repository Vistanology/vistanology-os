# Piloto W-API da Aline

O adaptador experimental usa o modo WhatsApp Web da W-API. O Nexus reutiliza a Inbox, a Outbox, o motor de recepção, a agenda, o atendimento humano e o Vista Pay simulado. A migration 0081 reserva a chave de vínculo W-API e exclui esse provedor da fila genérica da Meta. Nenhuma rota Twilio foi encontrada no código de execução.

## Estado observado em 04/12/2026

- `npm run wapi:probe` confirmou autenticação, instância conectada, plano de teste PRO e aparelho conferido por dois endpoints. O fundador completou o formulário e o vínculo com a clínica sintética foi validado. O teste PRO informado pela API expira em 11/12/2026 às 22h05 de Brasília. O perfil DPAPI contém os dados do piloto.
- A janela autorizada publicou somente o ingresso W-API e configurou os cinco eventos necessários. As sondas externas do gateway retornaram 404 para as rotas gerais. A URL secreta e o token permaneceram fora do repositório.
- Os exports oficiais OpenAPI e Postman foram conferidos. Para leitura foram usados `status-instance`, `fetch-instance` e `device`. A submissão de texto usa `/v1/message/send-text` e a resposta com `messageId` e `insertedId` indica aceitação na fila.

## Controles da janela

- A entrada requer número e instância exatos, evento recente, corpo de até 64 KiB e caminho com um segredo independente. O gateway remove o segredo do caminho antes de repassar ao loopback. A documentação disponível descreve a URL HTTPS sem apresentar uma assinatura de webhook. Quem obtiver a URL pode tentar forjar eventos. Use exclusivamente os dois números do piloto.
- O worker limita a janela a 15 minutos e a fila a 24 tentativas persistidas por instância dentro da janela. Reentregas usam a chave existente de deduplicação. O estado de conexão é consultado antes de cada envio. Desconexão, mudança de número e restrições identificadas interrompem o piloto. Timeout de submissão vira resultado desconhecido e exige verificação humana.
- `webhookDelivery` confirma a etapa de envio. O fornecedor cita `RECEIVED` e `READ`, mas os exports públicos examinados não descrevem o corpo do evento de status. Durante o piloto, conferir a entrega no celular ou nos logs do fornecedor. A persistência automática de entrega aguarda o contrato observado e validado.
- A allowlist usa o telefone exato configurado. Um `@lid` já verificado pode ser incluído no perfil. O ingresso normaliza o par de LID e telefone que o evento documentado apresenta para o contato permitido. LIDs isolados sem correspondência são ignorados.

## Execução depois da autorização

1. Confirmar que o número conectado é secundário dedicado. Se a instância estiver desconectada, abrir **Instâncias → Vistanology-Nexus-Pilot → Conectar** e escanear o QR Code pelo menu **Aparelhos conectados** nesse telefone. Preencher apenas o número dedicado e o destinatário na janela **Vistanology – Piloto W-API**. O token já pode permanecer no cofre.
2. Com `VISTA_SIMULATED_ONLY=1`, executar `npm run wapi:bind-pilot -- --apply`. Depois da aprovação de exposição e respostas, executar `npm run wapi:pilot -- --start` com `VISTA_WAPI_WEBHOOK=1`, `VISTA_WAPI_NETWORK=1` e `VISTA_WAPI_WINDOW_END` em ISO UTC de até 15 minutos. O executor usa o `cloudflared.exe` portátil de `.tools/wapi`, fora do Git.
3. O executor verifica as rotas externamente, aplica os webhooks sem publicar a URL secreta e mantém uma cópia em memória da configuração anterior. Também encerra a conexão e restaura os eventos temporários no fim da janela.
4. Do telefone autorizado, enviar **Oi**, **ACEITO** e **Tem horário amanhã?**. Selecionar procedimento, horário e dados sintéticos. No painel da equipe, clicar **Vista Pay → Simular recebimento**. Confirmar a reserva e testar assunção e retomada do atendimento humano.
5. Encerrar com `npm run wapi:stop` usando a mesma data da janela, fechar o túnel, limpar a área de transferência e restaurar os webhooks alterados. Conferir `npm run wapi:probe` após o encerramento.

[Documentação W-API](https://docs.w-api.app/) · [LITE e PRO](https://docs.w-api.app/lite-vs-pro/__intro__) · [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) · [Agenda local](http://127.0.0.1:5173/aline/) · [Painel da equipe](http://127.0.0.1:5173/aline/?equipe=1)
