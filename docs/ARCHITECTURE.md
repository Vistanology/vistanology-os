# Arquitetura local

A interface React e Vite usa o mesmo origin para acessar a API Fastify, por meio do proxy de desenvolvimento. A API traduz requisições em comandos do monólito modular. Better Auth persiste identidade e sessões no PostgreSQL. O worker usa o mesmo banco e o mesmo código de domínio.

O PostgreSQL tem papéis de migrations, aplicação e worker. O papel da API tem operações SQL limitadas. O isolamento por organização é aplicado por RLS a partir de valores locais à transação. A API deriva a identidade da sessão e autoriza o contexto, o vínculo, a permissão e o produto. O trabalhador obtém um evento por vez com uma função restrita e usa a organização e o identificador que vieram da reserva registrada no banco.

O comando de alteração do nome da organização é o primeiro fluxo completo. Ele confirma autorização, grava a alteração, acrescenta o evento de auditoria e insere a mensagem do outbox na mesma transação. O worker consome a mensagem e registra processamento e conclusão juntos. O recibo pela chave do evento torna a entrega interna idempotente. O recebimento persistido desta fase valida a infraestrutura para os consumidores que serão adicionados posteriormente.

As tabelas e relações iniciais estão em [DATA_MODEL](DATA_MODEL.md). O plano aprovado contém a ordem de liberação das superfícies seguintes.
