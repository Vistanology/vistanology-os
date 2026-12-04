# Capacidades

| Função | InfinitePay | Asaas Sandbox | Pix manual |
| --- | --- | --- | --- |
| Apresentação | Checkout hospedado com Pix e cartão | QR e Pix Copia e Cola | Orientação da equipe e conferência em extrato |
| Prazo | Expiração do checkout vinculada ao prazo da pré-reserva | Prazo do servidor limita exibição e aplicação | Prazo do servidor controla a agenda |
| Cancelamento externo | Indisponível pela API | API | Fora do Vista Pay |
| Devolução | App ou Conta Web, com conciliação manual | API e verificação por consulta | Conciliação manual |
| Webhook | Sem assinatura do provedor | Token de acesso independente | Sem webhook |
| Teste | Transporte local simulado | Sandbox oficial | PostgreSQL local |

Uma clínica que não autoriza confirmação por cartão deve ser informada de que o checkout exibe cartão. Recebimentos nessa modalidade entram em revisão.
