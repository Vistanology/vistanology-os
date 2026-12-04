# Matriz de testes

| Risco | Evidência |
| --- | --- |
| Emissão comercial indevida | PostgreSQL real com transporte injetado. Ausência de autorização e valor divergente provocam zero chamadas de emissão |
| Duplicação e resposta perdida | Dois workers com uma autorização consomem um despacho. Teste anterior verifica conciliação após timeout |
| Callback sem vínculo | Antes de iniciar a emissão, a Inbox comercial rejeita a notificação |
| Exposição de rotas | Proxy local rejeita rota, método, token no caminho e volume indevidos |
| WhatsApp sem número | Envelope com BSUID e envio simulado pelo campo `recipient` |
| Acesso administrativo | Titular visualiza projeção. Usuário sem direito de finanças não tem acesso |
| Jornada local | Edge com simulação, confirmação, atendimento humano, reagendamento e cancelamento |

A verificação comercial completa exige autorização e callbacks externos. [Regressão](REGRESSION.md)
