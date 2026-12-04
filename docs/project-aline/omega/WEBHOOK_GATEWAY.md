# Gateway de webhook

O comando `npm run dev:meta-webhook-proxy` usa a interface `127.0.0.1:3103` e exige a habilitação explícita da entrada Meta fora dos modos de teste e simulação. A rota única é `/api/webhooks/whatsapp`. O GET aceita o desafio oficial com parâmetros exatos e comparação em tempo constante. O POST limita a 128 KiB e confere HMAC SHA-256 sobre os bytes originais antes de encaminhar para o receptor local fixo. O receptor repete a verificação e limita o vínculo aos IDs do perfil. O gateway não encaminha cabeçalhos de autenticação do solicitante.

O gateway Meta admite 40 conexões simultâneas. O limite global de POST repõe cinco requisições por segundo, com pico inicial de 30, e devolve HTTP 429 quando excedido. Os gateways Asaas e InfinitePay continuam separados. Para operação externa, a aprovação precisa especificar domínio HTTPS, janela, rota, limite de requisições e encerramento. Use o protocolo do provedor com segredo de autenticação independente quando suportado. Preserve o bloqueio da API administrativa, frontend e PostgreSQL. O teste atual usa loopback e nenhum túnel.

[Webhooks Graph API](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
