# Proxy local do webhook Asaas Sandbox

O proxy escuta em `127.0.0.1:3101`. Aceita somente POST no caminho exato `/api/webhooks/asaas/<id da conexão>`, com JSON até 24.576 bytes e o token da conexão. O encaminhamento tem destino fixo na API local e a API valida novamente o token. O proxy rejeita saúde, autenticação, endpoints da organização e qualquer variação da rota. A execução não registra tokens nem corpos.

1. Crie uma conexão exclusiva para homologação no Asaas Sandbox. Gere um token aleatório de webhook separado da API Key e registre seu digest na configuração da conexão.
2. No diretório privado `%LOCALAPPDATA%/VistanologyOS/dev`, prepare `asaas-sandbox-proxy.json` com `connection` e `webhookToken`. Execute `npm run dev:asaas-webhook-proxy` com a API local em execução.
3. Com um túnel HTTPS autorizado, encaminhe somente para o proxy em `127.0.0.1:3101`. Verifique externamente que o método e caminho corretos exigem token e que saúde, autenticação, administração e outras rotas são rejeitadas.
4. Configure e verifique o recebimento no Asaas Sandbox. Ao concluir, desative o webhook criado e encerre o túnel e o proxy.

`npm test -- tests/asaas-webhook-proxy.test.ts` executa o servidor em loopback e verifica método, rota, token, limite e destino. A entrega externa aguarda HTTPS autorizado.
