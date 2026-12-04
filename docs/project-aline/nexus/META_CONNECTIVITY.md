# Conectividade Meta

O painel informado identifica o portfólio `29372750892419220`, o aplicativo **Vistanology - Vista Pay** (`1458686365842769`), o usuário de sistema **VistaIntegration** (`61597194511836`), a conta de mensagens (`1047208635058211`) e o Phone Number ID (`1527450027108431`) do remetente de teste **+1 555 636 6886**. A versão `v25.0` é a que aparece no painel desse app. Esses são metadados informados pelo fundador.

## Atribuição e rotação

1. No portfólio correto, abra **Configurações do negócio → Usuários do sistema → VistaIntegration → Atribuir ativos**. Em **Aplicativos**, verifique o vínculo do app Vistanology - Vista Pay. Em **Contas do WhatsApp**, selecione a conta de teste de ID `1047208635058211`. A Meta documenta a tarefa de gerenciar o app e a conta WhatsApp selecionados. Limite a atribuição a esses ativos.
2. Gere o token substituto para o app correto, depois de salvar a atribuição. Selecione `whatsapp_business_management`, `whatsapp_business_messaging` e `business_management` para o diagnóstico administrativo do portfólio. Registre a expiração escolhida no painel sem pressupor permanência. Para uso operacional futuro, mantenha os privilégios de administração separados quando a Meta permitir.
3. Substitua no painel os segredos expostos na conversa. Na raiz do repositório, use o formulário mascarado. O arquivo abaixo contém apenas metadados do teste.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action SaveMeta -MetaConfig docs/project-aline/nexus/meta-test-assets.json
npm run meta:probe
```

Em rotação do mesmo app, WABA e número, o perfil mantém o Verify Token. O App Secret e o Access Token entram só no prompt do Windows. O perfil usa DPAPI do usuário Windows.

## Diagnóstico

A sonda usa GETs oficiais para conferir validade, expiração do token e do acesso a dados, app emissor, tipo informado, titular esperado, escopos e alvos granulares, WABA, propriedade no portfólio, atribuição do usuário de sistema, Phone Number ID, modo e número de teste, saúde de mensagens e app inscrito na WABA. Os dados exibidos são estados sanitizados. Uma inscrição na WABA não prova a configuração do campo `messages` nem a entrega do callback.

A consulta de conectividade sem credencial recebeu HTTP 400 da Graph `v25.0`. O perfil local estava ausente e a sonda encerrou antes da autenticação. No navegador isolado, Meta Business pediu login. O aviso **As mensagens podem estar indisponíveis** continua sem causa confirmada. No painel autenticado, abra [Analisar problema](https://business.facebook.com/latest/whatsapp_manager/overview/?business_id=29372750892419220&tab=home&nav_ref=whatsapp_manager&asset_id=1047208635058211) e confira saúde de envio, vínculos e restrições daquele número. O campo `to` está vazio no comando fornecido. Configure o próprio destinatário de teste no painel antes de autorizar qualquer envio.

[Primeiros passos Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) · [Debug Token](https://developers.facebook.com/docs/graph-api/reference/debug_token/) · [Usuários do sistema](https://developers.facebook.com/docs/graph-api/reference/business/system_users/) · [Inscrições da WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps)
