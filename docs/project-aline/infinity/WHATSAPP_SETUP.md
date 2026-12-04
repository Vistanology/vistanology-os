# WhatsApp Cloud API de teste

1. Abra o [Painel de apps Meta](https://developers.facebook.com/apps/) e escolha criar um app com o caso de uso para conversar com clientes pelo WhatsApp.
2. Em Configuração da API, selecione uma conta e um número destinados ao teste. Confira o número antes de avançar. Copie o **WABA ID** e o **Phone Number ID** do ambiente de teste.
3. Gere o **Access Token** temporário no painel. Obtenha o **App Secret** nas configurações do app e gere localmente um **Verify Token** independente para o desafio do webhook. Guarde os segredos fora do OneDrive.
4. Quando houver autorização para o callback HTTPS, registre o webhook restrito e assine `messages`. Confira a assinatura HMAC, o vínculo dos IDs e os estados recebidos. O envio externo fica para a ordem autorizada com destinatário aprovado.
5. Para uma operação posterior, use o procedimento oficial de usuário do sistema, ativos atribuídos e permissões do ambiente autorizado.

A implementação aceita `from_user_id` e `recipient_user_id` quando a Meta entrega somente BSUID. O envio de texto usa `recipient` nesse caso. Contato pelo telefone mantém a trilha já existente quando os dois campos chegam. Vinculação de identidades por fontes diferentes exige política verificável antes do piloto.

[Introdução oficial em inglês](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) · [BSUID](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids) · [Configuração local dos segredos](../phase-04/whatsapp-cloud.md)
