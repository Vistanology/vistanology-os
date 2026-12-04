# Checkout InfinitePay no Vista Pay

A configuração financeira do estabelecimento seleciona o provedor ao criar a intenção. A intenção guarda conta, ambiente, referência, valor e prazo usados na emissão. Trocar a conexão ativa só afeta novas intenções. A fila de checkout, a Inbox e os movimentos usam chaves estrangeiras compostas com a organização e FORCE RLS.

A chamada a `/links` ocorre entre duas transações. A primeira registra o lease e a tentativa. A segunda grava a URL oficial. Se o processo perder a resposta, a intenção fica em `submission_unknown` e abre revisão. O sistema conserva o mesmo pedido para conciliar um eventual recebimento e bloqueia a repetição automática de POST.

O Asaas continua oferecendo Pix direto. O Pix convencional usa um comando financeiro autorizado que exige referência e horário do extrato e chama a mesma confirmação transacional da agenda.
