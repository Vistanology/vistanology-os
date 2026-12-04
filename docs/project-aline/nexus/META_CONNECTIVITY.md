# Conectividade Meta

O painel informado identifica o portfólio `29372750892419220`, o aplicativo **Vistanology - Vista Pay** (`1458686365842769`), o usuário de sistema **VistaIntegration** (`61597194511836`), a conta de mensagens (`1047208635058211`) e o Phone Number ID (`1527450027108431`) do remetente de teste **+1 555 636 6886**. A versão `v25.0` é a que aparece no painel desse app. Esses são metadados informados pelo fundador.

## Atribuição e rotação

O fundador confirmou em 04/12/2026 que atribuiu **Test WhatsApp Account** a **VistaIntegration** com **Acesso total**. A leitura autenticada da Graph ainda está pendente.

1. Gere um token substituto para o app correto. Selecione `whatsapp_business_management`, `whatsapp_business_messaging` e `business_management` para o diagnóstico administrativo do portfólio. Registre a expiração indicada no painel. Para uso operacional futuro, mantenha os privilégios de administração separados quando a Meta permitir.
2. Substitua o App Secret exposto na conversa. Na raiz do repositório, use o formulário mascarado. O arquivo abaixo contém apenas metadados do teste.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action SaveMeta -MetaConfig docs/project-aline/nexus/meta-test-assets.json
npm run meta:probe
```

Em rotação do mesmo app, WABA e número, o perfil mantém o Verify Token. O App Secret e o Access Token entram só no prompt do Windows. O perfil usa DPAPI do usuário Windows.

## Diagnóstico

A sonda usa GETs oficiais para conferir validade, expiração do token e do acesso a dados, app emissor, tipo informado, titular esperado, escopos e alvos granulares, WABA, propriedade no portfólio, atribuição do usuário de sistema, Phone Number ID, modo e número de teste, saúde de mensagens e app inscrito na WABA. `graphFailures` identifica a etapa e distingue falha de rede, resposta inválida e erro HTTP. No erro HTTP, exibe o código e subcódigo numéricos da Graph quando disponíveis. `messagingHealthIssues` exibe o tipo, o estado e os códigos numéricos das entidades afetadas quando informados pela Meta. A configuração do campo `messages` e a entrega do callback exigem verificação própria.

O código de saída do comando indica a verificação da identidade e dos vínculos esperados. Antes do piloto, confira separadamente `messagingHealth`, `messagingHealthIssues` e `webhookSubscription` no JSON.

A consulta de conectividade sem credencial recebeu HTTP 400, código 100, da Graph `v25.0`. O perfil local estava ausente e a sonda encerrou antes da autenticação. No navegador isolado, Meta Business pediu login. A causa do aviso **As mensagens podem estar indisponíveis** continua pendente. No painel autenticado, **Analisar problema** mostra saúde de envio, vínculos e restrições daquele número. O campo `to` está vazio no comando fornecido. O fundador deverá cadastrar o próprio celular como destinatário de teste. [Diagnóstico no WhatsApp Manager](https://business.facebook.com/latest/whatsapp_manager/overview/?business_id=29372750892419220&tab=home&nav_ref=whatsapp_manager&asset_id=1047208635058211)

Se a sonda retornar `190` ou o subcódigo `463` para o token, confira validade e expiração no painel e substitua-o pelo formulário. Para os códigos de permissão `10` e `200–299`, confira os escopos e a atribuição ao ativo indicados pela etapa que falhou. Se `messagingHealth` indicar restrição, compare os códigos por entidade com o painel **Analisar problema** antes de qualquer envio. [Solução de erros da Graph API](https://developers.facebook.com/docs/graph-api/guides/error-handling?locale=pt_BR)

[Primeiros passos Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) · [Debug Token](https://developers.facebook.com/docs/graph-api/reference/debug_token/) · [Usuários do sistema](https://developers.facebook.com/docs/graph-api/reference/business/system_users/) · [Inscrições da WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps) · [Erros Graph](https://developers.facebook.com/docs/graph-api/guides/error-handling) · [Saúde da WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/)
