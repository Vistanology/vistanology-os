# Rotação de credenciais

O token de acesso e o App Secret Meta informados no chat devem ser substituídos. O segredo Threads também foi exposto e precisa ser rotacionado no painel correspondente. Threads não participa da integração. A ação no painel cabe ao responsável pela conta. Os ambientes externos permaneceram inativos nesta execução.

- Meta. No app, rotacione o App Secret nas configurações básicas e emita um novo token pelo fluxo autorizado. Registre os substitutos em `scripts/omega-secrets.ps1 -Action SaveMeta` sem colar em chat ou linha de comando.
- Asaas. Emita outra chave do **Sandbox**. Use `-Action SaveAsaas` e o alias existente da configuração da clínica.
- InfinitePay. Emita nova chave na conta autorizada e registre com `-Action SaveInfinitePay`. Use o alias correto e preserve o vínculo do titular. Revise a autorização antes de ativar o worker comercial.

O script fica no repositório. Os perfis ficam em `%LOCALAPPDATA%\VistanologyOS\secrets` com DPAPI do usuário Windows e ACL limitada ao dono e ao sistema. Rode `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action Check` para verificar o diretório. O worker financeiro lê as chaves somente dos perfis protegidos e consulta os aliases e metadados no arquivo privado local existente. Os campos antigos de chave em JSON já podem ser removidos pelo operador após a migração, mantendo os demais metadados necessários. Para a Meta, a troca mantém a chave interna que cifra conversas e gera outro Verify Token.

Depois de salvar a Meta, copie **somente o Verify Token** para preencher o callback autorizado com `-Action CopyVerifyToken`. Limpe a área de transferência e seu histórico depois de configurar. O token de acesso e o segredo do app seguem nos prompts mascarados.
