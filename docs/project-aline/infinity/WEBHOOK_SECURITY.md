# Webhooks financeiros

`npm run dev:infinitepay-webhook-proxy` lê `infinitepay-webhook-proxy.json` no diretório privado do Vista Saúde. O arquivo requer `connection` UUID e `routeToken` hexadecimal de 64 caracteres. O token de rota é independente da API Key. O proxy escuta em `127.0.0.1:3102` e encaminha somente POST JSON no caminho exato para a API local. O teste bloqueia rotas de saúde e autenticação, variações do caminho, métodos diferentes e corpos acima do limite.

Uma notificação InfinitePay comercial só entra na Inbox depois que o despacho autorizável foi iniciado. A consulta autenticada é a prova para o ledger. A aplicação retenta falhas transitórias e registra revisão quando a consulta permanece indisponível. O proxy e os logs do túnel precisam redigir o caminho, que inclui o token. Publicação externa requer HTTPS aprovado e validação a partir de fora da máquina.

[Guia de proxy Asaas](../asaas-sandbox/webhook-proxy.md) · [Contrato oficial InfinitePay](https://www.infinitepay.io/checkout-documentacao)
