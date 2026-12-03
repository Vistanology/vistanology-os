# Arquitetura proposta e integração do site

Manter o monólito modular TypeScript no repositório atual, com Fastify, React, PostgreSQL e o worker. O site público e a Cloud API entram por adaptadores com contratos distintos e chamam os mesmos serviços de domínio. O painel Optical consome as APIs existentes e novas projeções por papel. Aline é um estabelecimento configurado, com ativação por recurso e credenciais externas por integração.

```mermaid
flowchart LR
    Site["Site da Aline"] --> Web["Recepção web"]
    Meta["WhatsApp Cloud API"] --> Edge["Entrada de webhooks"]
    Asaas["Asaas"] --> Edge
    Web --> Reception["Vista Reception"]
    Edge --> Inbox["Inbox PostgreSQL"]
    Inbox --> Worker["Worker TypeScript"]
    Worker --> Reception
    Worker --> Pay["Vista Pay"]
    Reception --> Agenda["Scheduling Core"]
    Reception --> Pay
    Pay --> Agenda
    Agenda --> Data["PostgreSQL e RLS"]
    Pay --> Data
    Reception --> Data
    Data --> Outbox["Outbox"]
    Outbox --> Worker
    Worker --> Meta
    Worker --> Asaas
    Panel["Painel Optical"] --> API["API administrativa"]
    API --> Data
```

| Fronteira | Responsabilidade e reaproveitamento |
|---|---|
| Scheduling Core | `agenda.ts`, `public-booking.ts`, inventário SQL, exclusão GiST, histórico e fluxo de pacientes. Único escritor das transições de ocupação. Operações públicas continuam passando por permissões limitadas e validação de publicação. |
| Vista Pay | Intenções e tentativas de cobrança, estados externos normalizados, reconciliação e política de recebimento. Adaptador encapsula URLs, credenciais, formatos e semântica do Asaas. O ledger registra o efeito financeiro após validação, com origem e vínculo inequívocos. |
| Vista Reception | Sessão administrativa por canal, máquina de estados, FAQ versionada, fila humana, controle de quem pode responder. Pode interpretar linguagem natural para sugerir intenções tipadas. Valores, identidade, agenda, confirmação e estorno passam por serviços determinísticos. |
| Canal web | Sessão de recepção de escopo mínimo, ações com idempotência e projeção segura para a interface pública React. Implementar apenas depois de estabilizar os contratos. |
| Canal WhatsApp | Adaptador liga Messaging Account e número a uma conexão do tenant, normaliza mensagens, eventos de entrega e ações interativas. Resolvido no servidor a partir de configuração validada. |
| API administrativa | Autenticação Better Auth, `withOrganization`, direitos de produto, papéis e SSE autorizados. Novo resumo comercial com projeções explícitas e trilha. Reaproveitar header, navegação, componentes Optical, agenda e financeiro. |

## Transações e processamento assíncrono

Inbox persiste em uma transação curta antes do reconhecimento ao provedor. Outbox registra trabalho junto com a alteração de domínio. Reutilizar o desenho de lease, visibilidade, deduplicação e falha do [worker atual](../../packages/foundation/src/outbox.ts). A operação externa fica fora da transação SQL. Separar tentativas por provedor e organização, limitar concorrência, usar espera exponencial com jitter e marcar resultados ambíguos para consulta. A gravação de retorno deve exigir lease vigente ou transição condicional. Reprocessamento manual fica auditado e idempotente.

Quando Pix estiver indisponível, os agendamentos sem sinal e atendimentos humanos autorizados continuam. Quando WhatsApp estiver indisponível, as reservas e confirmações verificadas continuam acessíveis pelo site/painel. Alertas por idade das filas, falhas permanentes e tempo sem webhook, mais reconciliação periódica, permitem distinguir um atraso externo de uma falha de processamento.

## Site público observado

Em 03/12/2026, a primeira consulta via ferramenta web não carregou. A consulta direta por HTTPS retornou 200, cabeçalho `Server: GitHub.com`, e `www` redirecionou ao domínio canônico. O HTML publicado tem estilos e script inline, viewport responsivo, um iframe existente e três links diretos para WhatsApp. A resposta consultada não apresentou CSP em header ou meta. O repositório do site e acesso à publicação ainda precisam ser confirmados, assim como os estilos de referência e o percurso visual em aparelhos reais. [Site público](https://alinerodriguesestetica.com.br/)

| Alternativa | Segurança e CSS | Desempenho e acessibilidade | Manutenção |
|---|---|---|---|
| Script isolado que cria iframe de origem Vista | CSS isolado por origem, política de frame por domínio, sessões e mensagens restritas | Launcher pequeno, iframe sob demanda, título, gerenciamento de foco e link alternativo | Um snippet e interface servida centralmente. Validar restrições de storage, clipboard e cookies em navegadores móveis. |
| Web Component com Shadow DOM | Isola a maior parte dos estilos. Código executa na origem e no contexto do site integrador | Pode gerar boa integração visual. Exige validação de foco, leitores de tela, fontes e conflitos com reset/variáveis | Contratos e distribuição JS mais rigorosos. Mudanças do host ainda pedem testes cruzados. |
| Página React própria tematizada | Origem própria, isolamento completo e configuração por estabelecimento | Link acessível como fallback. Uma navegação adicional e menor continuidade visual | Menor superfície e fácil de homologar. Reaproveita jornada pública e rotas de gestão. |
| Integração direta da API pelo site | CORS estrito, antifraude e sessão pública por contrato. CSS pertence ao site | Controle total da UX e maior custo de reproduzir acessibilidade | Frontend externo precisa acompanhar versões. Integrações sensíveis ficam no servidor Vista. |

**Proposta para a Phase 05.** Validar primeiro uma página tematizada e depois incorporar o mesmo front público em iframe carregado sob demanda. O único trecho hospedado no site é o launcher ou o iframe aprovado. Validar origem e destino exatos em `postMessage`, aceitar apenas eventos de UI tipados, limitar recurso com CSP `frame-ancestors` no documento incorporável e adotar opções de sandbox/permissions mínimas compatíveis com Copia e Cola. O token da sessão nunca transita em eventos de dimensionamento, analytics ou parâmetros de navegação. Testar Safari iOS, Android e Edge com teclado e leitores de tela. Preservar o CTA atual como alternativa de atendimento aprovada.

## Infraestrutura para a homologação

Especificar host TLS, proxy confiável, origem administrativa pública, cookies seguros, verificação de saúde, deploy e rollback, migration em processo dedicado, backups criptografados e restauração exercitada. Segregar credenciais entre papéis, organizações e ambientes, com segredo recuperado sob demanda via referência. Verificar o SMTP transacional antes de aceitar recuperação de conta, e validar MFA para funções de alto impacto. Fixar metas de recuperação, latência, fila e retenção com a proprietária e ensaiar degradação de cada provedor.
