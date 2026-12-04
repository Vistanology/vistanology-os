# Homologação InfinitePay

## Verificação autorizada

Consulta ao endpoint oficial `POST /payment_check`, usando uma referência de pedido, uma transação e uma fatura geradas para um cenário sem pagamento. Retorno HTTP 200 com `success: false`. Latência observada de 316 ms. A resposta demonstra alcance do endpoint e ausência de pagamento para o conjunto consultado. Titularidade, correspondência definitiva entre chave e conta, emissão e liquidação continuam pendentes. A documentação não descreve uma operação de consulta de titularidade para a chave do Checkout. [Contrato oficial](https://www.infinitepay.io/checkout-documentacao)

A credencial está no diretório privado do Vista Saúde, fora do OneDrive. A ACL do arquivo permite acesso ao usuário atual, SYSTEM e Administradores. O alias é destinado à homologação proposta pelo fundador. A clínica comercial da Aline requer seu próprio vínculo. Considere rotacionar a chave compartilhada após concluir a homologação.

## Operação a autorizar

| Item | Proposta |
| --- | --- |
| Recebedor | Conta da InfiniteTag terminada em 6t6, indicada pelo fundador. Confirmar a InfiniteTag na Conta Web e a titularidade antes de habilitar |
| Titular autorizado | A confirmar pelo fundador e pelo titular, caso sejam pessoas distintas |
| Valor | R$ 1,00, mínimo documentado |
| Finalidade | Uma pré-reserva sintética e um link único com prazo curto |
| Operação | Autorizar especificamente a emissão de um único link. Pagamento manual posterior por pagador independente e autorizado |
| Taxas | Conferir os valores do canal e da modalidade na Conta Web antes da aprovação |
| Devolução | Ação manual pelo titular no App ou Conta Web, com autorização separada e conferência do extrato |
| Riscos | O link é comercial, pode aceitar cartão e não dispõe de cancelamento via API. A expiração e conciliação preservam a agenda se o recebimento for tardio |

A entrega HTTPS exige endpoint isolado e autorização de exposição. Use uma conta segregada para o piloto. A aprovação de emissão deve identificar a intenção, conta, valor, responsável, comprovante de autorização e validade. [Checklist anterior](../infinitepay/homologation-checklist.md) · [Central de ajuda da InfinitePay](https://ajuda.infinitepay.io/pt-BR/articles/10766888-como-usar-o-checkout-integrado-da-infinitepay)
