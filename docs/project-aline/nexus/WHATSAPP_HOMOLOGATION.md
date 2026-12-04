# Homologação WhatsApp Nexus

## Antes da janela

- Confirmar titularidade e atribuição com a [sonda de leitura](META_CONNECTIVITY.md). Conferir o campo `messages` e o vínculo do app com a WABA.
- Aprovar separadamente o callback HTTPS, o destinatário específico e o primeiro envio. Usar o remetente de teste **+1 555 636 6886**, o próprio celular do fundador habilitado como destinatário na Meta e o template de teste **hello_world**, idioma **en_US**, após conferir a prévia e eventual custo na conta. A finalidade é verificar aceite e entrega sem comunicar clientes.
- Confirmar que a clínica demonstrativa usa exclusivamente o provedor simulado. Com autorização, registrar o destinatário no Windows sem publicá-lo e preparar a vinculação local:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/omega-secrets.ps1 -Action SavePilotRecipient
$env:VISTA_SIMULATED_ONLY='1'
npm run meta:bind-pilot -- --apply
```

O comando de vínculo valida os ativos por leitura oficial e grava apenas a associação local da organização demonstrativa. O envio permanece desativado.

## Execução autorizada

1. Registrar a primeira submissão no painel de teste. Guardar o identificador da mensagem e procurar o evento de entrega separadamente. O template e o destinatário devem estar disponíveis na Meta antes do envio.
2. Após aprovar a resposta automática ao destinatário, iniciar `npm run dev:local` com `VISTA_WHATSAPP_TEST_PILOT=1`, `VISTA_WHATSAPP_WEBHOOK=1` e `VISTA_WHATSAPP_NETWORK=1`. O supervisor local mantém `VISTA_SIMULATED_ONLY=1`. Usar o gateway e a janela do [runbook de webhook](WEBHOOK_GATEWAY.md).
3. Enviar **Oi**, aceitar receber mensagens e testar **Tem horário amanhã?**, depois escolher procedimento e horário. Os horários vêm do PostgreSQL da demonstração. Após a pré-reserva, simular o sinal no painel **Vista Pay → Simular recebimento**, com permissão de recebimento da clínica.
4. Verificar que a recepção só declara confirmação depois de o worker aplicar o recebimento. Pedir atendimento da equipe, assumir, responder e retomar a automação. Encerrar a janela e voltar à demonstração normal.

A sequência com eventos Meta assinados, Graph simulado, transações PostgreSQL, falha de entrega e handoff passou localmente. A primeira mensagem oficial, a entrega, o webhook HTTPS e a homologação externa continuam pendentes.

[Cloud API da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
