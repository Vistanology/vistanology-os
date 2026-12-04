# WhatsApp Cloud API

A integração usa o webhook oficial e o endpoint Graph para mensagens. O POST valida a assinatura HMAC dos bytes antes de interpretar o JSON. A dupla WABA e Phone Number ID resolve a clínica. O remetente e a capacidade de conversa ficam cifrados. A Inbox deduplica identificadores, e a fila de saída preserva a janela de 24 horas, consentimento, opt-out e status reportados pela Meta.

O worker retenta HTTP 429 com atraso progressivo. Um timeout ou uma resposta com resultado ambíguo entra em revisão operacional, pois a Meta pode já ter aceitado a mensagem. Enquanto a equipe humana assume uma conversa, respostas automáticas que ainda estão na fila ficam suprimidas. O worker limita templates aos nomes e idiomas autorizados na credencial daquela conexão.

Para homologar com a Meta, o fundador precisará de:

- Aplicativo Meta associado ao portfólio empresarial, WhatsApp Business Account ID e Phone Number ID de teste.
- App Secret, verify token aleatório e token de acesso de teste com `whatsapp_business_messaging`. A operação de templates usa permissões de gerenciamento no fluxo administrativo da Meta.
- Versão Graph habilitada no aplicativo, assinatura do campo `messages`, destinatários de teste autorizados e endpoint HTTPS restrito a `/api/webhooks/whatsapp`.
- Configuração privada `whatsapp-webhook.json` com `appSecret`, `verifyToken` e `dataSecret`, e `whatsapp-outbound.json` com o mesmo `dataSecret` e `providers` por referência do vínculo. Cada provedor guarda `graphVersion`, `accessToken` e a lista de `templates` com nome e idioma.
- Habilitação explícita do vínculo e dos gates `VISTA_WHATSAPP_WEBHOOK=1` para a API e `VISTA_WHATSAPP_NETWORK=1` para o worker, após autorização externa.

Classificação atual: integrado localmente, com transporte simulado. Nenhuma conta foi criada, vinculada ou contactada. [Plataforma WhatsApp Business](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/) · [Webhooks Meta](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) · [Templates da conta](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)
