# Gateway de webhook Nexus

O gateway reutiliza a porta `3103` em loopback, com destino fixo na API local. O caminho exposto é `/api/webhooks/whatsapp`. GET valida o desafio com Verify Token independente. POST verifica o HMAC SHA-256 do corpo original, o limite de 128 KiB e o limite global de requisições. A API repete a verificação da assinatura. No piloto, WABA, telefone e destinatário saem do perfil protegido e são filtrados antes da persistência. O worker seleciona somente as mensagens desse vínculo e destinatário.

## Janela externa proposta

O túnel e a alteração de callback dependem de autorização separada. Nenhum cliente `cloudflared` ou `ngrok` foi encontrado no PATH. Caso um `cloudflared` oficial já esteja disponível e seu uso seja aprovado, a janela proposta é de 15 minutos:

```powershell
$env:VISTA_SIMULATED_ONLY='1'
$env:VISTA_WHATSAPP_TEST_PILOT='1'
$env:VISTA_WHATSAPP_WEBHOOK='1'
npm run dev:meta-webhook-proxy
```

Em outro terminal, `cloudflared tunnel --url http://127.0.0.1:3103`. O callback será `https://<host-temporário>/api/webhooks/whatsapp`. Configure o Verify Token copiado pelo operador com `-Action CopyVerifyToken`. Valide externamente que a raiz e rotas administrativas respondem 404. Depois do teste, encerre o túnel com Ctrl+C, encerre o gateway e restaure a configuração anterior **somente se** a inscrição ou callback tiver sido criado para essa janela. Preserve inscrições de terceiros. A URL temporária e o token do desafio ainda não foram configurados no painel.

[Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) · [Webhooks Graph API](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
