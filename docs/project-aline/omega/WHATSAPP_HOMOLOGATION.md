# Homologação WhatsApp Cloud API

**Estado atual:** transporte simulado. O diagnóstico ao app e a entrega externa aguardam credenciais substitutas, número de teste, destinatário de teste autorizado e callback HTTPS aprovado.

1. Salvar o perfil protegido e confirmar a identidade do app e os vínculos com `npm run meta:probe`.
2. Autorizar explicitamente o número de teste e o destinatário no painel. Validar vínculo da WABA e número com a organização Vista antes de ativar a rede.
3. Em janela autorizada, disponibilizar apenas o gateway do webhook no callback de teste aprovado. Validar o desafio e conferir o evento de teste assinado com idempotência.
4. Em ordem separada de envio, testar mensagem do número de teste, resposta no intervalo permitido, pausa pelo operador, `PARAR`, retomada autorizada e estados de entrega. Registrar estado e identificador interno, sem telefone real ou payload bruto.
5. Desativar assinatura do callback temporário, encerrar o ingresso e voltar ao modo sintético.

O piloto local verifica consentimento, opt-out, transporte de texto e recipient BSUID, vinculação e deduplicação. A habilitação de terceiros e as permissões comerciais dependem do perfil efetivo do negócio na Meta.

Depois de aprovar os modelos no painel Meta, registre os nomes e idiomas autorizados com `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action SaveTemplates`. O script aceita pares como `confirmacao_reserva:pt_BR`, separados por vírgula, no perfil protegido. A lista não dispara envio.
