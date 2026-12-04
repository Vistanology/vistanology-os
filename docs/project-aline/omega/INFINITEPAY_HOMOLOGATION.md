# Homologação InfinitePay

Aline mantém a InfinitePay como instituição prioritária. O histórico contém uma consulta de leitura com referências sintéticas que respondeu HTTP 200, sem pagamento localizado. Esse resultado está documentado na [ordem Infinity](../infinity/INFINITEPAY_HOMOLOGATION.md).

A proposta de homologação é um checkout único de R$ 1,00, em estabelecimento controlado e titularidade confirmada, com callback aprovado, intenção persistida e autorização por operação. Emissão, pagamento, entrega HTTPS, conciliação e devolução externa desse teste ainda aguardam aprovação. O fluxo do app preserva URL única persistida e revisão humana diante de resposta perdida. A InfinitePay fica em transporte simulado na demonstração.

Quando a titular autorizar, abra as **Configurações do Checkout** no app ou na Conta Web da InfinitePay. Ligue **Habilitar checkout integrado**, confirme a InfiniteTag da própria conta e gere uma chave dedicada na mesma tela para as opções de expiração e pagamento único. Registre a chave diretamente no perfil protegido com `-Action SaveInfinitePay`. A página de documentação usa a conta real quando gera um link. A autorização do teste deve indicar explicitamente qual conta receberá e quem fará a eventual devolução.

[Documentação oficial Checkout Integrado](https://www.infinitepay.io/checkout-documentacao)
