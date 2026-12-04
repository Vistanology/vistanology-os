# Homologação do Asaas Sandbox

**Estado em 04/12/2026.** Implementação local e testes de contrato concluídos. Configuração privada de provedor e autorização do modo externo ausentes na estação verificada. Sem contas configuradas ou chamadas ao Sandbox por esta execução. O endpoint externo de webhook também permanece pendente.

## Pré-requisitos autorizados

1. Conta recebedora Asaas Sandbox da operação de teste com Pix habilitado e conta pagadora Sandbox com saldo de teste. Preparar cliente sintético dentro da conta recebedora. [Fluxo de teste de QR](https://docs.asaas.com/docs/testing-pix-qr-code-payment)
2. Para o estabelecimento sintético, provisionar `pay_connection` com `provider=asaas`, `environment=sandbox`, WalletId da conta, referência do cliente sintético e alias da credencial. Guardar apenas SHA-256 do segredo de webhook em `webhook_digest`. A conexão nasce desativada, até que o operador autorizado confira conta e ambiente.
3. Depois do bootstrap local, `pay-db.env` contém a credencial separada do worker. No mesmo diretório privado, fornecer `pay-providers.json` com um objeto indexado pelo alias e a propriedade `apiKey`. Usar somente chave de prefixo Sandbox. O processo `npm run dev:pay` usa o modo externo mediante `VISTA_PAY_ASAAS_SANDBOX=1`, fora de `VISTA_TEST` e de execução simulada.
4. Disponibilizar, com autorização, endpoint HTTPS `/api/webhooks/asaas/:connection`. Vincular eventos e configurar token próprio. Evitar imprimir chave, token, QR e referências de cliente em logs ou evidências.

## Evidências para liberação

- Obter WalletId, criar cobrança Pix pelo cliente sintético e conferir vencimento, QR e Copia e Cola. Manter evidência sanitizada de que o QR tem ciclo separado da pré-reserva.
- Liquidar exclusivamente na conta pagadora Sandbox. Capturar entrega autenticada, repetição, leitura independente com `pixTransaction`, recebimento em BRL e evento único da agenda.
- Simular resposta perdida após o POST, checar preservação da referência, singularidade da cobrança e backoff.
- Expirar a primeira retenção e ocupar a vaga por segunda reserva. Verificar cancelamento quando permitido e crédito tardio registrado em revisão, sem ressuscitar a vaga.
- Solicitar estorno parcial e integral em cobrança sintética. Verificar marcador, retorno pendente, confirmação por consulta, saldo insuficiente e ausência de duplicatas.
- Validar campos, fuso e latência reais do provedor. Anexar evidências sanitizadas e atualizar o checkpoint após o aceite.

A conta comercial da Aline, o cadastro individual de pagadoras reais, as regras de cancelamento/estorno, o proxy público e a implantação são trabalhos autorizados separadamente. O uso do cliente sintético previamente provisionado serve ao piloto Sandbox.
