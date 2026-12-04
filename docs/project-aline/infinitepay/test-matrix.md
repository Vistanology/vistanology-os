# Testes executados

`npm test -- tests/aline-checkout.integration.test.ts tests/aline-pay.integration.test.ts` passou 14 testes em 04/12/2026. Quatro cobrem o checkout e o Pix manual, e dez preservam a regressão de Pix e estornos existente.

Os testes passam pelo banco real e pelo transporte simulado, incluindo emissão concorrente, contrato do pedido, resposta perdida, notificação falsa, duplicação, conta ou pedido divergente, modalidade desabilitada, recebimento tardio após cancelamento e proteção da baixa manual. A homologação do gateway comercial e a entrega por HTTPS dependem da ordem externa.
