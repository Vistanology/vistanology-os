# Integrações

| Canal | Implementação local | Homologação |
|---|---|---|
| E-mail | Better Auth grava os links de verificação e recuperação em caixa fora do repositório. | Escolher provedor e validar remetente, entrega, autenticação do domínio e tentativas. |
| WhatsApp | O worker registra entrega simulada. Os fluxos mantêm consentimento, opt-out, lembretes e deduplicação. | Escolher integração oficial, aprovar templates, verificar telefones e validar entrega e callbacks antes de liberar o canal. |
| Web Push | A fila, o escopo por destinatário, a perda da sessão e o fallback foram testados. O worker só envia se a configuração privada estiver ativa. | Validar a inscrição, a entrega e a revogação nos navegadores e dispositivos-alvo. |
| Assinatura | A Vistanology registra contrato e recebimento administrativo. | Definir o processo comercial. Cobrança bancária e checkout ficam fora do escopo local. |
| Convênio | O Vista Saúde registra verificações e faturamento manuais. | Homologar com dados sintéticos de cada operadora. A integração TISS pertence ao roadmap. |

Para Web Push, informe `VISTA_WEB_PUSH_ENABLED=1` e `VISTA_WEB_PUSH_PUBLIC_KEY` nas configurações privadas da API e do worker. Use `VISTA_WEB_PUSH_PRIVATE_KEY` e `VISTA_WEB_PUSH_SUBJECT` somente no worker. A demonstração usa os avisos internos.
