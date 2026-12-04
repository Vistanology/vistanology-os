# Contratos oficiais do Checkout

- A base é `https://api.checkout.infinitepay.io`. O adaptador envia `X-Api-Key` só ao host oficial, rejeita redirects e usa a tag do estabelecimento.
- `POST /links` recebe o pedido persistido em `order_nsu`, item com valor em centavos, callbacks HTTPS de configuração e `options.single_payment`, `options.valid_until` e os meios Pix e cartão.
- `POST /payment_check` usa a tag persistida, a referência interna e a dupla `transaction_nsu` e `slug` da notificação. A evidência financeira é a resposta independente.
- `amount` é o valor original. `paid_amount` é o valor cobrado e pode incluir diferenças comerciais. Ele não é o crédito líquido. A consulta usada não informa liquidação líquida ou data exata do pagamento.

[Documentação do Checkout](https://www.infinitepay.io/checkout-documentacao) · [Central de ajuda](https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay) · [Portal para desenvolvedores](https://www.infinitepay.io/desenvolvedores) · [Checkout](https://www.infinitepay.io/checkout)
