# Configuração Meta

O painel fornecido identifica o aplicativo **Vistanology - Vista Pay**, ID **1458686365842769**. O estado de análise mostrado lista ícone quadrado, URL da política de privacidade, instruções de exclusão de dados e categoria. Esses campos dizem respeito à submissão do app. A validade do token e os vínculos WhatsApp são consultados separadamente.

## Diagnóstico de leitura

1. No painel do app, consulte **Configurações do app → Básico** para ID e segredo do app. Rotacione o segredo e o token expostos segundo [rotação de credenciais](SECRET_ROTATION.md).
2. Em **WhatsApp → Configuração da API** (ou caso de uso WhatsApp no painel do app), selecione a conta e o número de teste da Meta. Confira o ID da conta do WhatsApp Business e o ID do número no mesmo painel. O ID do portfólio empresarial está em **Configurações do negócio → Informações do negócio**.
3. No PowerShell do usuário que vai operar o processo, rode `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action SaveMeta`. Use os valores substitutos no prompt mascarado. O alias é o identificador de credencial do vínculo Vista que o operador responsável configura. Para tentar descobrir WABA ou número, deixe o campo em branco. O perfil com campos em branco serve para a consulta, e a ativação local exige os dois IDs confirmados.
4. Rode `npm run meta:probe`. O comando valida o app emissor, a expiração informada, os escopos de gerenciamento e mensagens, o acesso à WABA e a presença do número nela. Quando o token inclui uma única WABA no escopo granular e a consulta confirma acesso, o comando informa o ID. Na lista de números, informa o ID descoberto somente se houver um único número. A verificação empresarial, o estado e o modo do telefone aparecem quando a Meta devolve esses campos. Confirme o portfólio associado pelo painel. Se houver mais de uma opção, selecione o número **de teste** e salve os IDs completos.

A referência oficial consultada mostra Graph `v27.0`. Confirme a versão habilitada no painel ao configurar. A sonda não registra URLs de requisição ou respostas brutas. A URL de `debug_token` inclui o token inspecionado apenas na chamada oficial por HTTPS.

## Material de submissão

- [Ícone PNG 1024 × 1024](meta-compliance/vistanology-meta-1024.png), derivado da marca Vistanology existente.
- Minutas locais de [privacidade](http://127.0.0.1:5173/aline/informacoes/privacidade.html), [termos](http://127.0.0.1:5173/aline/informacoes/termos.html) e [exclusão](http://127.0.0.1:5173/aline/informacoes/exclusao.html).
- Selecionar, entre as categorias disponíveis no painel, a mais compatível com operação de agenda e atendimento empresarial. Confirmar contato e revisar as minutas com a titular antes de publicar em HTTPS aprovado. Os endereços locais servem à revisão interna.

[Introdução Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) · [Debug Token](https://developers.facebook.com/docs/graph-api/reference/debug_token/) · [Contas e números WhatsApp](https://developers.facebook.com/docs/whatsapp/business-management-api/guides/) · [Contas da empresa](https://developers.facebook.com/docs/graph-api/reference/business/owned_whatsapp_business_accounts/) · [Painel de aplicativos](https://developers.facebook.com/apps/)
