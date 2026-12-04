# Limites e ameaças

- **Despacho sem consentimento** — o banco admite uma aprovação exata por intenção. O usuário da aplicação não registra aprovação por API.
- **Entrada forjada** — caminho restrito, tamanho limitado, referências ligadas à conta e consulta financeira independente. O webhook InfinitePay não usa assinatura do provedor.
- **Resposta perdida** — o worker registra resultado desconhecido e conserva a autorização consumida.
- **Dados entre clínicas** — FORCE RLS, escopo explícito, vínculos compostos e permissões no servidor.
- **Identidade de mensageria** — vínculo WABA/Phone Number ID, HMAC e união validada de telefone e BSUID. Unificação de consentimento entre identidades permanece em avaliação.
- **Exposição de credenciais** — ACL privada, redaction de logs e rotação após teste. Em produção, usar segredo gerenciado e segregado por integração.

A política de minimização e retenção da operação real requer validação própria. [Modelo de ameaças anterior](../05-security-threat-model.md)
