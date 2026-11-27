# Fase 12 · Verificação integrada

## Resultados locais

| Verificação | Resultado |
|---|---|
| TypeScript, ESLint, build e Drizzle Check | Aprovados. |
| Vitest com PostgreSQL 18.7 | 30 testes passaram. |
| Playwright Edge | Quatro jornadas passaram, com execução clínica e comercial em 1440 e 390 px. |
| Playwright PWA em build de produção | Dois testes passaram. Instalação, atualização, offline, cache público e nove larguras. |
| npm audit | Zero vulnerabilidades reportadas nesta instalação. |
| Preservação do Master Prompt | SHA-256 `FC6CA811ECE7D4D82C57D900C178616A5BA322B223036B9F3D9CE23763E86F66`. |

A integração foi executada pelo caminho normal da API com sessões e banco reais. Os casos críticos incluem autorização global versus clínica, RLS com conexão reutilizada, aprovação e recusa concorrentes, reserva entre estabelecimentos, vencimento e vencedor único na lista de espera, recepção, retorno, convênio, recebimento e estorno, filtros de notificação e exportação protegida.

A rodada consolidada validou logo em WebP vindo do navegador, gestão de equipe, arraste no calendário e alternativa acionável por toque. O Edge expôs rótulos e foco no fluxo por teclado. As capturas têm dados sintéticos.

## Demonstração executada

Na compilação local, o Edge entrou em Cali Saúde, leu uma versão de relatório e duas obrigações, abriu a fila do dia em 390 px e verificou que a mesma identidade recebeu HTTP 403 ao consultar o financeiro de Miss Fortune Saúde. A API, o worker e a PWA permaneceram ativos em loopback. As capturas `demo-financeiro.png` e `demo-recepcao-mobile.png` mostram a base demonstrativa.

## Restauração

`npm run db:verify-restore` restaurou a base `vista_dev` em `vista_restore_20261127171913_4bdd2562`. Origem e restauração apresentaram 2 organizações, 12 pacientes sintéticos, 7 agendamentos, 2 obrigações, 45 migrations e 63 tabelas com RLS forçado. Após a restauração, a consulta de pacientes em contexto vazio usando `vista_app` retornou zero.

O backup foi gravado fora do OneDrive. SHA-256 `658FB68C844C7B64C12072CA15DA24B93EF3A0A3843D61639AFF2B4CE57073FC`.

## Limites da verificação

A demonstração usa PostgreSQL persistente e dados sintéticos. E-mail e WhatsApp usam entrega simulada. O teste de Web Push cobre inscrição sintética e fila local. Entrega externa e validação assistiva em dispositivos reais permanecem na homologação. Nenhuma infraestrutura externa foi publicada.

Consulte a [matriz de cenários](../../docs/ACCEPTANCE.md), as [integrações](../../docs/INTEGRATIONS.md) e a [demonstração](../../docs/DESMONSTRACAO.md).
