# Control Center — checkpoint de retomada (02/12/2026)

O estado interrompido após f882c83 foi preservado: migration0052, endpoints e validações de agregados. A migration foi aplicada em vista_test. O novo shell separa a navegação global da clínica, com visão geral, produtos, organizações, contratos, pagamentos administrativos, suporte, eventos e auditoria. As operações comerciais continuam no módulo canônico; não há impersonation ou leitura de pacientes. O diretório/detalhe agora ignora respostas abortadas.

Validações: typecheck, lint, build e db:check passaram. A jornada comercial antiga passou em Edge desktop/mobile após adaptação à nova navegação; consultas agregadas e página de auditoria foram verificadas na mesma jornada. A suíte unitária/integração teve43/44 passando: o teste de relatório mensal não localizou a competência esperada em fixture anterior; investigação pendente. O primeiro teste falhou integralmente porque PostgreSQL local estava desligado; a instância local foi reiniciada. Um lock Vite antigo referia PID2416, atualmente svchost.exe, sem listener5173; removido somente esse lock.

Auditoria read-only em vista_dev: 184 eventos totais,133 programados,31 disponíveis e atrasados além de5min,20 concluídos,0 em processamento,0 em retentativa,0 falhas permanentes. Registro agregado em reports/v1.2-aurora-final/security/control-queue-audit.json. Os31 atrasados são uma pendência real: verificar execução do worker, sem limpar lembretes futuros ou presumir falha definitiva. A visão da fila usa conjuntos sobrepostos explicitamente identificados.

Ainda falta: teste de autorização pós-revogação, captura focada Light/Night, investigação dos31 atrasados, auditoria de SQL e UX, suíte completa após ajustes. FIN-D é checkpoint parcial; Aurora não é RC. Próximo: continuar FIN-D e depois FIN-E a FIN-J.

## Diagnóstico da fila resolvido localmente

Não havia processo do worker. O aplicativo Worker foi iniciado com node_modules/.bin/tsx.cmd apps/worker/src/main.ts, em janela oculta, com logs em %LOCALAPPDATA%/VistanologyOS/dev. A segunda auditoria read-only mediu185 eventos totais,133 futuros,0 disponíveis/atrasados,52 concluídos,0 falhas. Houve um novo evento entre leituras; nenhuma limpeza manual foi executada. A presença do worker após reinício do Windows ainda requer serviço/supervisão operacional na etapa de prontidão. A jornada Edge desktop/mobile passou novamente com consulta agregada, auditoria paginada e401 depois de encerrar sessão.

## Evidência visual focada

Edge real: visão geral desktop Light e eventos mobile Night em reports/v1.2-aurora-final. Os números dessas imagens pertencem a vista_test, que acumula fixtures sintéticas de muitas execuções; não devem ser confundidos com a auditoria agregada vista_dev. A jornada comercial e a consulta de auditoria paginada passaram desktop/mobile em14,8s. Ainda falta avaliação completa das demais telas e benchmark isolado.
