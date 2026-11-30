# Finalização Aurora — lote A: experiência pública

Base funcional 2fffa6e; HEAD inicial59798d9 acrescentava somente documentação. Ordem de finalização preservada integralmente em V1.2_AURORA_FINALIZATION_ORDER.md, SHA256 CD2CE62CC4402AA04A13371774F79669E5B58E7833F45FE15C5B8027F7FE794E. Documentos fundadores e checkpoints anteriores preservados.

## Entrega funcional

Jornada sem conta administrativa em seis etapas: modalidade, plano/serviço, profissional, data/horário, identificação e revisão. Oferece somente modalidades e combinações publicadas. Ver todas as opções exige resolver a modalidade antes de prosseguir. Escolhas e contato ficam apenas em memória; voltar e selecionar novamente o mesmo valor preserva o progresso.

Migration0050 amplia somente metadados públicos autorizados: duração, dia civil da clínica e regras de aprovação/cancelamento. Não publica valores internos, repasse, prazo de convênio, pacientes ou contatos privados. Corrigida a consulta de planos para excluir combinações de serviços/profissionais/vínculos inativos. Novo public_availability_days calcula um mês limitado usando o inventário existente, sem dados de ocupantes. EXECUTE novo é restrito a vista_app; search_path fixo.

O calendário visual e botões de horário usam disponibilidade real. Respostas de uma seleção anterior são abortadas/descartadas. No celular, cabeçalho das etapas seguintes é compacto; escolher dia leva aos horários, e a ação Escolher outro dia retorna ao calendário. Alternativa por data existe em controle explícito.

A reserva só recebe estado de confirmação depois da gravação e da consulta autoritativa. Convênio continua pendente de verificação/aprovação, inclusive quando particular é automático. Políticas configuradas são exibidas na revisão; preços permanecem a confirmar com a clínica, pois não existe autorização específica de publicação de preços.

## Recuperação e gerenciamento

Submissão usa corpo e chave imutáveis quando o resultado é incerto. Repetição recupera a reserva pelo token derivado, inclusive se o link público foi desativado após gravar. Estado atual é consultado no PostgreSQL; token expirado/revogado não é reativado.

A revisão encontrou uma falha adicional na implementação inicial: HTTP429 depois de perda de resposta descartava a tentativa. Regressão foi primeiro executada e falhou; correção mantém a tentativa para qualquer erro posterior enquanto o resultado não estiver conhecido. Teste usa limitador real com estado de janela controlado na base de testes; não fabrica429 nem altera o limite de produção.

Gerenciamento por hash agora remonta o contexto quando o token muda. Resposta atrasada de outro token não substitui a reserva vigente. Resumo inclui profissional, modalidade e prazo; permite presença, cancelamento, reagendamento e antecipação conforme regras existentes. Resultado de escrita incerto exige atualizar o estado antes de outra ação, sem afirmar indevidamente que o horário original permanece.

## Verificações observadas

- Baseline reexecutada:40 testes passaram em40,09s; lint/typecheck passaram.
- Suíte ampliada:42 testes unitários/integração em48,14s, com disputa anônima, metadados publicados, limites de mês, replay, expiração, adulteração e revogação.
- Suíte completa:24 E2E em2,8min. Depois,8 jornadas públicas/clínicas reforçadas em2,0min, incluindo429 real, retorno sem perda de seleção, respostas reais atrasadas, troca de token e perda de resposta já persistida.
-3 PWA em16,3s; lint/typecheck/build/db:check passaram.
- Migration aplicada em vista_test e vista_dev. Restauração aprovada com51 migrations,63 tabelas FORCE RLS e contagens da demonstração preservadas:4 organizações,30 pacientes,206 agendamentos,8 obrigações.
- Backup privado SHA256 7BF9068F2C3E7E38F66AA82A44A946C723727FEDEA0526D81D7092F1D02A48E1.

Falhas intermediárias: fixture de revogação tentou remover somente o hash, sendo rejeitada pela restrição appointment_management; corrigida removendo validade e hash juntos. Nome acessível do serviço de convênio foi explicitado para permitir interação inequívoca. Um ensaio foi interrompido para corrigir isso antes de continuar. A jornada longa tem60s para dois percursos completos e duas corridas controladas, mantendo todas as asserções. Não houve edição de frontend durante as execuções válidas.

## Evidência e limites

Evidências focadas em reports/v1.2-aurora-final/{desktop-light,desktop-dark,mobile-light,mobile-dark}/public-*.png. São fixtures novas de vista_test, escala1,1440×900/390×844; não são comparações da Horizonte. Fluxos também verificam320/360/390/430 sem overflow. Galerias anteriores não foram regeneradas.

A integração existente de WhatsApp é de avisos simulados; não havia desafio de verificação de posse do telefone no código anterior. A interface declara isso, sem marcar telefone como verificado. Entrega real/verificação por provedor continua dependência externa; não foi criado um falso selo de verificação. Revisão ampliada de acessibilidade, retenção, carga e auditoria final permanecem pendentes. Não classificar RC com base neste lote.

## Próxima tarefa

Ficha administrativa de pacientes e proteção concorrente, incluindo dois vínculos de recepcionista distintos, seções autorizadas e paginação por paciente. Os demais lotes da ordem continuam obrigatórios.
