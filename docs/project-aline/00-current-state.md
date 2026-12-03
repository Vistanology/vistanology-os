# Project Aline 001 · Phase 00 — Fundação e auditoria

Auditoria de 03/12/2026 sobre `74c121a1cb56c07bdd760c96c0da1783500b0cc4`. A contratação de Aline Rodrigues Estética Avançada e Humanizada foi informada pelo responsável comercial. A verificação técnica usa exclusivamente dados sintéticos.

## Preservação

- A entrada estava em `release/v1.2-aurora`, com índice e arquivos rastreados limpos. Havia 176 arquivos não rastreados em `reports/`: cinco ZIPs, quatro arquivos de checksum e 167 arquivos da galeria `visual-review-0342cb3`. O inventário foi verificado por SHA-256 antes e depois. Os artefatos ficam fora do commit da auditoria.
- A branch local `codex/project-aline-phase-00` parte diretamente de `74c121a`. Para uma revisão lado a lado ou recuperação do código, crie outro worktree no commit de base, sem fazer reset no workspace. Para a V1.1, use a referência local `visual-review-0342cb3` ou o commit `0342cb3`. Em caso de perda dos arquivos não rastreados, use as cópias preservadas dos ZIPs e da galeria. O Git sozinho recupera apenas o que foi versionado.
- O commit Optical porta Central, cabeçalho, seletor, sidebar clínica, dashboard e Laboratório Aero. A referência visual e sua adaptação estão em [optical](../../apps/web/src/optical/) e a comparação em [galeria Optical](../../reports/aurora-optical/index.html). O [checkpoint Aurora](../../reports/v1.2-aurora-final/CHECKPOINT.json) registra demonstração local aprovada. Aceite pessoal, propagação da apresentação Optical e validação assistiva manual permanecem sujeitos ao processo Aurora. Esta auditoria é documentação da implantação comercial e não muda a classificação Aurora.

## Stack e limites reais

Monorepo npm. Node 26.13.0 e npm 11.20.0 no host. API Fastify 5.12.8 com Zod e Better Auth 1.7.28 em `apps/api`. React 19.3.1 com Vite 8.4.0 em `apps/web`. Worker Node em `apps/worker`. Domínio, consultas SQL e Drizzle 0.45.4 em `packages/foundation`, PostgreSQL 18.7, 56 migrations e papéis de execução separados. O lockfile fixa dependências e `npm ls --depth=0` conferiu a instalação local. TypeScript estrito. [Arquitetura anterior](../ARCHITECTURE.md) · [Rastreabilidade](../REQUIREMENTS_TRACEABILITY.md)

O bootstrap usa Windows, PostgreSQL e HTTP de loopback. O Vite faz proxy para a API durante o desenvolvimento. A configuração `APP_ORIGIN` aceita apenas host local. O runtime grava e-mails de recuperação em caixa privada de desenvolvimento e carrega configurações por papel fora do OneDrive. Nenhum pipeline de implantação, proxy TLS, serviços gerenciados de produção ou manifesto de infraestrutura foi encontrado no Git. [Configuração](../../packages/foundation/src/config.ts) · [Entrada da API](../../apps/api/src/main.ts) · [Supervisão](../../scripts/dev-local.mjs)

## Classificação por módulo

| Módulo | Classificação | Comportamento observado ou limite |
|---|---|---|
| Conta, identidade e sessões | Operacional e testado | Login com verificação de e-mail, reset revoga sessões, convites de uso único. Melhor Auth consulta a sessão no servidor. Entrega por e-mail é local. [Auth](../../packages/foundation/src/auth.ts) · [Testes](../../tests/foundation.integration.test.ts) |
| Vínculos, papéis, produto e isolamento | Operacional e testado | Cargo por estabelecimento, vínculo e contrato vigentes, escopo por transação e RLS. As suítes exercitam acesso direto com contexto cruzado, revogação e separação do operador global. [Acesso](../../packages/foundation/src/access.ts) · [Guardas](../../apps/api/src/guards.ts) |
| Central, shell e dashboard Optical | Parcialmente implementado | A apresentação usa APIs reais de agenda, fila, avisos, configurações e saldo. As funções e elementos do protótipo importados para o React convivem com módulos Aurora. As suítes passaram e o aceite visual segue pendente. [Dashboard](../../apps/web/src/clinic-overview.tsx) · [Central](../../apps/web/src/hub-home.tsx) |
| Clínica, equipe e catálogo | Operacional e testado | Onboarding, cadastro por especialidade, preço total opcional em centavos, duração e vínculo profissional. Expediente, folgas e exceções entram no inventário. Política comercial de sinal e avaliação requer extensão. [Schema](../../packages/foundation/src/clinic-schema.ts) · [Horários](../../packages/foundation/src/schedules.ts) |
| Agenda, retornos e lista de espera | Operacional e testado | Agendamento, reagendamento, cancelamento, espera, retornos e folga entre atendimentos. O PostgreSQL protege o intervalo do mesmo profissional inclusive entre clínicas. A fase comercial ainda precisa distinguir retenção por pagamento de aprovação manual. [Agenda](../../packages/foundation/src/agenda.ts) · [Exclusão GiST](../../packages/foundation/migrations/0039_clinical_agenda_integrity.sql) |
| Agendamento público Aurora | Operacional e testado | Publicação opt-in de pares serviço/profissional, horários reais, disputa com um vencedor, repetição recuperável, expiração da aprovação manual e gestão por token. A reserva particular publicada entra confirmada no fluxo atual, sujeita à validação de disponibilidade. O fluxo de convênio usa aprovação. [Rotas](../../apps/api/src/public-booking.ts) · [Fluxo SQL](../../packages/foundation/migrations/0018_public_booking_flows.sql) · [Testes](../../tests/aurora-public.integration.test.ts) |
| Pacientes e recepção presencial | Operacional e testado | Ficha administrativa, importação, histórico, controle de versão, chegada, atendimento e SSE. Telefones podem ser compartilhados. A autorização para juntar identidades entre canais requer um fluxo próprio. [Pacientes](../../packages/foundation/src/patients.ts) · [Recepção](../../packages/foundation/src/reception.ts) |
| Financeiro operacional | Operacional e testado | Obrigações, recebimentos parciais manuais, saldo, ajustes e estornos internos, com paginação e escopo. A assinatura Vistanology tem fluxo próprio. [Financeiro](../../packages/foundation/src/finance.ts) · [Testes](../../tests/aurora-financial.integration.test.ts) |
| Sinal e Pix | Inexistente | Ausentes cobrança individual no provedor, QR, autenticação de evento, comprovação por API, conciliação e confirmação vinculada à retenção. O lançamento financeiro manual usa regras operacionais próprias. |
| Messenger e avisos internos | Operacional e testado | Conversas internas por participante e notificações limitadas por escopo. Adotar componentes visuais só onde couber. A regra de participação do chat da equipe difere da fila de atendimento ao público. [Comunicação](../../packages/foundation/src/communication.ts) |
| E-mail e WhatsApp de demonstração | Somente visual ou simulado | A caixa local e o histórico de entregas simuladas funcionam, com outbox e preferências. Ausentes envio/recebimento Cloud API, webhooks Meta e homologação do número. [Integrações](../INTEGRATIONS.md) · [Outbox](../../packages/foundation/src/outbox.ts) |
| Web Push | Parcialmente implementado | Fila, configuração VAPID e envio opcional existem. A supervisão desativa envio externo na demonstração. A matriz de dispositivos reais depende de homologação. [Worker](../../apps/worker/src/main.ts) |
| Conversação web/WhatsApp e transferência humana | Inexistente | A jornada atual é um formulário público. Faltam identidade de canal, sessão de conversa, entrada de mensagens, fila de atendimento externa e transferência de controle. |
| PWA, administração e relatórios | Operacional e testado | Há cache de recursos públicos, gestão comercial separada, auditoria e exportações. A [execução atual](09-test-baseline.md) discrimina cobertura e limites. |
| Infraestrutura comercial | Com defeitos ou riscos | Configuração vinculada a loopback, envio de recuperação simulado e ausência de evidência de TLS, alertas centralizados, recuperação operacional com metas e implantação homologada. A restauração local foi verificada. |

## Pontos de engenharia

- O fluxo anônimo (`book_public`) e o administrativo (`createBookedAppointment`) têm orquestração própria. A base já compartilha inventário e regras SQL de ocupação. Centralizar a nova transição financeira e a retenção nessa base evita copiar regras para o adaptador WhatsApp.
- Os tipos de estágio aparecem em mais de uma fronteira de API/UI. Uma eventual ampliação de estado exige buscar filtros, dashboard, SSE, relatórios, regras de expediente e gestão pública. O provider não deve alimentar esses enums diretamente.
- O painel Optical calcula indicadores com respostas da operação e combina vários endpoints. Para os indicadores comerciais de sinal e conversa, planejar projeções autorizadas no servidor, fuso local, moeda, deduplicação e estados explícitos de vazio, erro e atualização. `Aguardando aprovação` e `Aguardando Pix` precisam continuar distinguíveis.
- A limitação pública atual usa o IP observado pelo Fastify com janelas fixas. Com um proxy de produção, a configuração precisa preservar a identidade de rede verificável, limitar por tenant e proteger os poucos horários disponíveis do abuso. [Threat model](05-security-threat-model.md)
- A reemissão idempotente do token público atual é derivada do segredo de autenticação e da intenção. Incluir um teste de rotação e planejar chaves de finalidade específica, com migração de capacidade para reservas existentes. [Token público](../../packages/foundation/src/public-booking.ts)

## Índice da entrega

1. [Requisitos e aceite comercial](01-product-requirements.md)
2. [Arquitetura, implantação e integração do site](02-system-architecture.md)
3. [Modelo de domínio e transições](03-domain-model.md)
4. [Plano de contratos HTTP e eventos](04-api-contract-plan.md)
5. [Segurança e privacidade](05-security-threat-model.md)
6. [WhatsApp Cloud API](06-whatsapp-integration.md)
7. [Pix e Asaas](07-pix-integration.md)
8. [Roadmap e proposta da Phase 01](08-implementation-roadmap.md)
9. [Baseline reproduzível](09-test-baseline.md)
