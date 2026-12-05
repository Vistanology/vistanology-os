# Conectividade Meta

O painel informado identifica o portfólio `29372750892419220`, o aplicativo **Vistanology - Vista Pay** (`1458686365842769`), o usuário de sistema **VistaIntegration** (`61597194511836`), a conta de mensagens (`1047208635058211`) e o Phone Number ID (`1527450027108431`) do remetente de teste **+1 555 636 6886**. A versão `v25.0` é a que aparece no painel desse app. Esses são metadados informados pelo fundador.

## Atribuição e rotação

O fundador confirmou em 04/12/2026 que atribuiu **Test WhatsApp Account** a **VistaIntegration** com **Acesso total**. A leitura de ativos na Graph confirmou a WABA e o número. A atribuição para o usuário de sistema segue pendente de verificação com uma credencial desse usuário.

1. Gere um token substituto para o app correto. Selecione `whatsapp_business_management`, `whatsapp_business_messaging` e `business_management` para o diagnóstico administrativo do portfólio. Registre a expiração indicada no painel. Para uso operacional futuro, mantenha os privilégios de administração separados quando a Meta permitir.
2. Substitua o App Secret exposto na conversa. Na raiz do repositório, use o formulário mascarado. O arquivo abaixo contém apenas metadados do teste.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action SaveMeta -MetaConfig docs/project-aline/nexus/meta-test-assets.json
npm run meta:probe
```

Em rotação do mesmo app, WABA e número, o perfil mantém o Verify Token. O App Secret e o Access Token entram só no prompt do Windows. O perfil usa DPAPI do usuário Windows.

## Diagnóstico

A sonda usa GETs oficiais para conferir validade, expiração do token e do acesso a dados, app emissor, tipo informado, titular esperado, escopos e alvos granulares, WABA, propriedade no portfólio, atribuição do usuário de sistema, Phone Number ID, modo e número de teste, saúde de mensagens e app inscrito na WABA. `graphFailures` identifica a etapa e distingue falha de rede, resposta inválida e erro HTTP. No erro HTTP, exibe o código e subcódigo numéricos da Graph quando disponíveis. `messagingHealthIssues` exibe o tipo, o estado e os códigos numéricos das entidades afetadas quando informados pela Meta. A configuração do campo `messages` e a entrega do callback exigem verificação própria.

O código de saída do comando padrão indica a verificação da identidade e dos vínculos esperados. Antes do piloto, confira separadamente `messagingHealth`, `messagingHealthIssues` e `webhookSubscription` no JSON. O modo de comparação executa somente GETs com os escopos disponíveis. Informa a divergência de identidade mesmo quando a leitura de ativos é possível e retorna sucesso quando uma das contas lista o ID e o telefone esperados.

```powershell
npm run meta:probe -- --compare-waba 1146533854638465
```

## Resultado autenticado de 04/12/2026

- A Graph `v25.0` listou o Phone Number ID `1527450027108431` e o número esperado na WABA `1047208635058211`. O `selected_asset_id` `1146533854638465` retornou HTTP 400, código 100, subcódigo 2388339, para a tentativa de leitura como WABA com a credencial disponível. A configuração permaneceu com os IDs confirmados.
- A consulta direta do número confirmou `CONNECTED`, verificação `VERIFIED`, qualidade `GREEN` e modo `LIVE`. A WABA retornou `TIER_250`. O app apareceu inscrito na WABA. O modo `LIVE` falha na validação de remetente `SANDBOX` do piloto local. A entrega do callback permanece pendente.
- O token salvo foi rejeitado com código `190` por conter uma chave de fechamento no final. Retirar esse caractere apenas na leitura permitiu a autenticação. A Graph informou tipo `USER`, titular divergente de `VistaIntegration` e escopo `business_management` insuficiente. Os dois escopos WhatsApp foram reconhecidos. A sonda padrão encerrou com código 1 e a comparação com código 0.
- A saúde de envio retornou `BLOCKED`. A WABA informou `141006` para forma de pagamento. O Business informou `141010` para verificação empresarial e `131000`, um erro genérico. A WABA informou `business_verification_status=not_verified`. O painel **Analisar problema** é o próximo ponto para conferir as restrições da conta. [Diagnóstico no WhatsApp Manager](https://business.facebook.com/latest/whatsapp_manager/overview/?business_id=29372750892419220&tab=home&nav_ref=whatsapp_manager&asset_id=1047208635058211) · [Códigos de saúde da Meta](https://www.postman.com/meta/whatsapp-business-platform/documentation/y5swede/moved-whatsapp-flows-api?entity=request-24926895-ff328cdd-7035-4001-8c43-6aa4235e62e1)
- O template `hello_world` em `en_US` está `APPROVED` na WABA e tem categoria `UTILITY`. O fundador informou que já cadastrou o destinatário no painel. A autorização de envio, a confirmação de eventual custo e a liberação do remetente seguem pendentes. [Primeiro envio de teste](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)

Se a sonda retornar `190` ou o subcódigo `463` para o token, confira validade e expiração no painel e substitua-o pelo formulário. Para os códigos de permissão `10` e `200–299`, confira os escopos e a atribuição ao ativo indicados pela etapa que falhou. Se `messagingHealth` indicar restrição, compare os códigos por entidade com o painel **Analisar problema** antes de qualquer envio. [Solução de erros da Graph API](https://developers.facebook.com/docs/graph-api/guides/error-handling?locale=pt_BR)

[Primeiros passos Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) · [Debug Token](https://developers.facebook.com/docs/graph-api/reference/debug_token/) · [Usuários do sistema](https://developers.facebook.com/docs/graph-api/reference/business/system_users/) · [Inscrições da WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps) · [Erros Graph](https://developers.facebook.com/docs/graph-api/guides/error-handling) · [Saúde da WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/)

## Revalidação Final Activation em 04/12/2026

- `npm run meta:probe` encontrou no perfil DPAPI o token anterior, de tipo `USER`. O token fornecido para Final Activation foi usado em memória, em chamadas de leitura à Graph `v25.0`. O `debug_token` confirmou o app, o tipo `SYSTEM_USER`, os dois escopos WhatsApp e ausência de expiração fixa informada. O perfil protegido manteve o token anterior.
- O `debug_token` e `/me` retornaram `122099029455573150`, e `/me` retornou o nome `VistaIntegration`. O checkpoint esperava `61597194511836`. O token não inclui `business_management`. A consulta a `system_users` retornou HTTP 403, código 200, e `assigned_users` não confirmou nenhum dos dois IDs. A equivalência entre eles permanece sem prova. Os identificadores da configuração permaneceram como estavam.
- A leitura autenticada voltou a confirmar a WABA `1047208635058211`, o Phone Number ID `1527450027108431`, o estado `CONNECTED`, a qualidade `GREEN`, o limite `TIER_250` e o modo `LIVE`. A saúde voltou como `BLOCKED`. Permanecem `141006` na WABA e `141010` e `131000` no Business. O benefício de envio de teste sem custo ainda não pôde ser confirmado para esse remetente. [Diagnóstico no WhatsApp Manager](https://business.facebook.com/latest/whatsapp_manager/overview/?business_id=29372750892419220&tab=home&nav_ref=whatsapp_manager&asset_id=1047208635058211) · [Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
- A WABA voltou a listar o app em `subscribed_apps`. A leitura do app não listou assinatura do objeto `whatsapp_business_account`. O campo `messages` e o callback precisam de conferência no painel e de um desafio HTTPS bem-sucedido. A Meta orienta a configurar webhooks WhatsApp no App Dashboard. [Assinaturas do app](https://developers.facebook.com/docs/graph-api/reference/app/subscriptions/)
- A Graph ainda lista `hello_world/en_US` como `APPROVED`, categoria `UTILITY`. O envio permanece pendente de liberação e autorização específica.
