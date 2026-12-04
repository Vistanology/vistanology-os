# Arquitetura Omega

Web e WhatsApp compartilham o motor de recepção. O contexto cifrado conserva a etapa e as opções da conversa. O agendamento e a emissão continuam pelos comandos de domínio, sob os vínculos e políticas da organização. O pagamento é confirmado pelo Vista Pay em transação e o aviso persistido é entregue pela fila da recepção.

A Meta é composta pelo perfil protegido do usuário de serviço, diagnóstico só de leitura, gateway restrito e API receptora. A recepção da API confere a assinatura e associa WABA e número ao vínculo operacional persistido. O worker de saída exige que o número e o alias da fila coincidam com o perfil local aprovado.

A estrutura de pagamento usa a configuração por organização descrita em [Vista Pay](../phase-02/architecture.md) e no [adaptador InfinitePay](../infinitepay/architecture.md). A Omega não acrescentou migrations.
