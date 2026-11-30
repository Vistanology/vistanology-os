# Financeiro Aurora — 30/11/2026

O limite silencioso de 200 obrigações foi substituído por páginas de 50 e totais sobre a seleção completa no PostgreSQL. Busca por paciente, modalidade, situação e período de vencimento são aplicados juntos no servidor. A interface distingue previsto, cobrado, recebido bruto, estornado, líquido e saldo conhecido; valores a definir são contados separadamente. O dashboard também usa o saldo completo.

Migration 0049 cria financial_dashboard_page, com SECURITY DEFINER, search_path fixo, EXECUTE revogado de PUBLIC e verificação finance_access. Todos os joins e agregações limitam organização explicitamente. O operador global sem vínculo clínico recebe null. Bigint na agregação e validação de inteiros seguros no contrato evitam overflow de 32 bits. Credenciais runtime continuam sem propriedade das tabelas.

Próximos 50 agendamentos sem obrigação são consultados independentemente da paginação de cobranças. Preparar uma obrigação na segunda página reinicia a seleção e abre o registro criado. Comandos financeiros existentes, idempotência, ledger e justificativas foram preservados. Leituras antigas do histórico são descartadas após cancelamento.

## Evidências

- 38 testes unitários/integração passaram em 25,08s; cenário financeiro com 253 obrigações, soma superior a 2^31, seis páginas, filtros, estorno, recebimento parcial, desconhecido/gratuito, candidato futuro e troca de tenant.
- 12 jornadas Edge passaram em 56,0s. Duas novas jornadas exercitam 61 cobranças, totais constantes entre páginas, busca de obrigação antiga, recebimento real e preparo na página 2.
- 3 PWA passaram em 13,3s. Lint, typecheck, build e db:check passaram.
- Migration aplicada em vista_test e vista_dev. Restauração real passou com 50 migrations, 63 tabelas FORCE RLS, 4 organizações, 30 pacientes, 206 agendamentos e 8 obrigações.
- Backup privado SHA256 4EEAEBB0C54B05D39399E318D1FF4E91D0CCCC35E2F8CC7EC6015B576A003C93.

Uma execução intermediária da nova fixture foi rejeitada pela FK appointment_professional_service_fk: o vínculo do profissional ao serviço faltava no teste. Fixture corrigida; nenhuma restrição foi relaxada. A suíte completa subsequente passou. Uma execução anterior com alteração de frontend durante HMR foi desconsiderada e repetida com fonte congelada.

## Limites

Datas filtram vencimento, enquanto recebimentos/estornos representam todo o histórico das obrigações selecionadas. Isto não é relatório de fluxo de caixa por data de recebimento. A página e os totais são consistentes no mesmo statement; navegação entre páginas pode refletir novos lançamentos concorrentes, sem promessa de snapshot entre requisições. Não há comprovação de carga representativa ou prontidão de produção. A diretiva Aurora permanece parcial.
