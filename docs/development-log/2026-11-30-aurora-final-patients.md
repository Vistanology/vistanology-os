# FIN-B — Ficha administrativa e concorrência

30/11/2026. Continuação do checkpoint87ec8d2. Ordem vigente preservada integralmente em V1.2_AURORA_FINALIZATION_ORDER.md. Este lote não conclui a Aurora.

## Implementação

PATCH de paciente exige expectedVersion, hash SHA256 vinculado à organização, identificador, campos editáveis e updatedAt. A linha é bloqueada com SELECT FOR UPDATE; a comparação ocorre dentro da mesma transação com contexto/RLS. Uma mudança efetiva avança o instante pelo menos1ms, inclusive para impedir reaproveitamento de versão ao restaurar os mesmos campos. Um envio sem alteração mantém a versão e não duplica auditoria/outbox. Versões de outro paciente são recusadas. A alteração do telefone remove a preferência anterior de WhatsApp; não transfere consentimento para outro número.

Na interface, stale_patient é diferente de conflito de identificador administrativo. O rascunho permanece no formulário e o salvamento fica bloqueado. Consultar a versão atual não remonta nem preenche campos silenciosamente. A pessoa compara os valores, ajusta o formulário e autoriza usar a versão consultada, ou descarta explicitamente. Uma terceira edição concorrente ainda será recusada. Os campos ficam desabilitados durante o envio.

PatientRecord consulta o servidor por paciente+organização e verifica as permissões de cada seção: cadastro/contatos com patient.read; agendamentos, movimentações, retornos e planos utilizados com appointment.manage; financeiro com patient.read e finance.read. Não existe prontuário, diagnóstico ou alegação de telefone verificado. A visão geral mostra clínica e próximo atendimento confirmado/pendente quando autorizado. Convênios mostram uso em agendamentos, inclusive cancelados, sem afirmar cobertura atual. O histórico apresentado é de movimentações de agendamento.

As coleções têm páginas de50+1, ordenação determinística e filtros temporais no servidor. A busca global de pacientes aceita páginas além de200. A migration0051 acrescenta patientId à consulta financeira existente, tanto nas obrigações quanto nos candidatos a recebimento antecipado. Totais continuam relativos a toda a seleção, preservando validação de centavos. Abrir operações financeiras a partir da ficha passa o UUID e utiliza o módulo financeiro canônico. Não se busca por nome de homônimo e não há segundo formulário de lançamentos. Sair do escopo é explícito; navegar para outro módulo limpa o filtro.

## Revisão de limites

Releitura técnica após a implementação, pelo mesmo agente: todos os novos SELECTs incluem organização e paciente; joins de referências incluem organização; seção inválida é rejeitada por Zod; seções não autorizadas retornam403; paciente de outra clínica retorna404. A função financeira mantém SECURITY DEFINER com search_path fixo, guarda finance.read e grants anteriores. Não foram adicionadas tabelas, políticas permissivas ou privilégios de proprietário. Não confundir esta releitura com a auditoria independente FIN-I ainda pendente.

Listagem e ficha descartam respostas abortadas. A troca de clínica desmonta o componente, e a navegação financeira remonta o painel por paciente. Os campos e versões não são gravados em armazenamento do navegador.

## Falhas intermediárias e correções

Uma edição por script leu três arquivos com a codificação padrão do Windows e converteu acentos incorretamente. Dois testes detectaram a alteração nas expectativas de WhatsApp e CSV. A codificação UTF8 foi restaurada, o diff revisado e a suíte repetida:44/44 passaram. A edição não foi aceita como resultado válido.

A inspeção da captura mobile mostrou colunas da comparação sobrepostas. O componente recebeu layout próprio de linhas e quebra de palavras. A jornada de conflito foi repetida em desktop e390px; a captura foi reinspecionada. Formulários operacionais e a matriz Light/Night continuam sujeitos ao polimento e à acessibilidade finais.

## Verificações finais

44 testes unitários/integração passaram em44,80s, PostgreSQL real. Incluem escrita simultânea por duas identidades (um200 e um409), versão alheia, ausência de versão, revisão explícita, no-op sem evento extra, consentimento de contato, permissões por seção, paciente fora de contexto, página201 e dois homônimos com55 obrigações/agendamentos versus um registro reservado. Páginas50+5 sem IDs repetidos e totais financeiros completos foram conferidos.

Quatro E2E focados passaram em25,9s, Edge real desktop/mobile, com contas de recepção distintas e cookies separados. A suíte completa passou28/28 em2,5min, incluindo ficha preenchida, todas as seções e navegação financeira por ID. PWA3/3 em16,0s; lint/typecheck/build/db:check passaram. Build469,89kB JS (129,02kB gzip). Migration0051 aplicada em vista_dev e vista_test. Restauração52 migrations/63 FORCE RLS aprovada; demonstração principal mantém4 organizações,30 pacientes,206 agendamentos e8 obrigações. SHA256 do backup privado:9E17EC5FB72BAECD34702F0641F5413B1477CEC6A1741A85673B34D714410876. Logs locais: .tools/aurora-patients-{integration,full-e2e,pwa,typecheck,lint,build,migrations,restore}.log.

Evidência focada: reports/v1.2-aurora-final/{desktop-light,mobile-light}/patients-*.png. São fixtures persistidas em vista_test; não constituem a galeria final, o benchmark ou aceite de produção.
