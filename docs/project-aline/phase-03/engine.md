# Vista Reception Engine

A API de recepção é habilitada por clínica. A conversa fica vinculada à organização, ao canal e a uma capacidade opaca cujo hash é persistido. As credenciais temporárias da agenda ficam no contexto cifrado, associado à capacidade. O lock da conversa serializa mensagens concorrentes. A chave e o conteúdo da mensagem identificam o replay. Pré-reserva, criação da intenção financeira e avanço da conversa compartilham a transação.

O motor usa o catálogo e a disponibilidade públicos do Vista Saúde. A publicação de endereço e preços tem configuração própria. A confirmação consulta o estado persistido pela agenda e pelo Vista Pay. As dúvidas clínicas são encaminhadas à equipe. O núcleo funciona sem uma API de IA.

Fluxo local verificado com PostgreSQL e PSP simulado. O teste cobre rejeição de canal, clínica e origem inválidos, replay concorrente e espera por confirmação independente. A API de atendimento humano e as interfaces do fundador seguem nos lotes D e F.
