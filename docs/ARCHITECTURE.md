# Arquitetura local

React e Vite compõem a interface. A API Fastify traduz requisições em comandos do monólito modular. Better Auth persiste identidade e sessões no PostgreSQL. A PWA é emitida no build e o proxy mantém navegador e API na mesma origem local.

O PostgreSQL tem papéis de migrations, aplicação e worker. A identidade vem da sessão. A aplicação autoriza o contexto, o vínculo, a permissão e o produto em cada transação. RLS, chaves compostas e constraints protegem os dados na segunda fronteira. A administração comercial opera com funções específicas e sem obtenção automática de um vínculo de clínica.

A agenda centraliza cálculo e escrita. Uma exclusão por profissional e intervalo protege reservas pendentes e confirmadas em clínicas distintas. Na lista de espera, a oportunidade e a troca de reserva são persistidas, com deduplicação e revalidação na transação.

O transactional outbox registra efeitos assíncronos ao lado do comando. O worker adquire tarefas com lease e registra a conclusão. O mesmo processo trata expiração, redistribuição da lista de espera, retenção, relatórios e entrega autorizada. SSE revalida a sessão e recupera avisos do destinatário. O service worker da PWA armazena recursos públicos do build.

As entidades principais estão em [Modelo relacional](DATA_MODEL.md). As transições estão em [Regras operacionais](BUSINESS_RULES.md). O [plano aprovado](APPROVED_ENGINEERING_PLAN.md) preserva as decisões de base.
