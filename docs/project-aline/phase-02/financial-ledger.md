# Ledger, saldos e estornos

A intenção fixa centavos esperados, preço conhecido do procedimento, BRL, conta, referência e pré-reserva. O ledger armazena movimentos de recebimento e devolução em linhas próprias, com a cobrança, a referência externa, valor bruto, líquido quando informado, taxa derivada e tempos disponíveis. Os papéis de execução operam via funções privadas. Efeitos de cobrança são acrescidos, sem reescrever movimentos anteriores.

Uma intenção de R$ 50 para um procedimento de R$ 237,89 com sinal aplicado registra R$ 50 recebidos e R$ 187,89 de saldo do procedimento. O líquido e a taxa nunca substituem o bruto. A projeção subtrai do saldo apenas os movimentos da cobrança aplicada. Uma segunda cobrança que tenha sido efetivamente paga permanece como crédito em conciliação. Um preço sem total conhecido permanece nulo.

O estorno exige `finance.adjust`, motivo e chave idempotente. Existe apenas um pedido ativo por intenção. A soma devolvida não excede o recebimento verificado da cobrança. Repetição da chave e do conteúdo recupera o mesmo pedido. O worker consulta devoluções do provedor antes de solicitar, e uma resposta HTTP aceita não gera lançamento de devolução. Em timeout, consulta o marcador persistido; a ambiguidade vai para revisão sem repetir POST. Estorno integral e parcial usam a mesma regra. Agenda e disponibilidade mantêm o estado anterior ao estorno.

O financeiro administrativo existente continua com suas obrigações e recebimentos próprios. A associação futura usa estabelecimento, agendamento, intenção e movimentos. Evita-se nesta fase publicar um segundo recebimento administrativo da mesma entrada.
