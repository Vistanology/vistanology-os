# Lote A — Asaas Sandbox

Em 04/12/2026, a API Sandbox autenticou a credencial, retornou uma carteira e confirmou que a chave Pix cadastrada correspondia à informada. As credenciais e referências ficam no diretório local privado.

| Verificação | Resultado observado |
| --- | --- |
| Cliente e cobrança sintéticos, QR e Pix Copia e Cola | HTTP 200. QR, payload e validade presentes |
| Simulação oficial e consulta independente | HTTP 200, estado RECEIVED, Pix e referência de recebimento |
| Worker, Inbox, agenda e ledger | Emissão real no Sandbox. A entrega local ao endpoint real obteve 401 com token inválido e 200 nas duas entregas válidas. PostgreSQL registrou um evento de Inbox, um recebimento e reserva confirmada |
| Cancelamento | Asaas Sandbox confirmou o cancelamento de uma segunda cobrança |
| Estornos | O adaptador passou a ler a coleção vazia e a autorização pendente observadas no Sandbox. O Asaas aceitou o pedido parcial e retornou AWAITING_CRITICAL_ACTION_AUTHORIZATION na consulta. O simulador respondeu HTTP 400 invalid_action. Nenhuma devolução entrou no ledger. O saldo integral aguarda a primeira devolução |
| Pagamento tardio | A confirmação oficial retornou HTTP 200 após o prazo. A consulta independente confirmou Pix recebido. A entrega local ao endpoint gravou um recebimento e uma revisão. A reserva original continuou expirada e a nova pré-reserva ocupou a vaga |
| Entrega HTTPS externa | Pendente. Proxy restritivo passou em loopback. A entrega externa ainda depende de túnel HTTPS autorizado e webhook temporário |

A amostra direta mediu uma requisição por operação. Carteira 181 ms, cliente 724 ms, emissão 1.031 ms, QR 366 ms, consulta anterior 183 ms, confirmação 611 ms e consulta posterior 190 ms. A confirmação no ensaio integrado levou 500 ms. A confirmação oficial do pagamento tardio levou 536 ms.

[Simulação oficial de pagamento](https://docs.asaas.com/reference/confirmar-pagamento) · [Simulação de estorno](https://docs.asaas.com/changelog/endpoints-para-simula%C3%A7%C3%A3o-do-fluxo-de-estorno-em-sandbox)

Consulte [a preparação do proxy](webhook-proxy.md).
