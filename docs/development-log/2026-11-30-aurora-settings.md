# Configurações por contexto e edição concorrente — 30/11/2026

O perfil foi dividido em Identidade, Contato, Agenda e Regras de atendimento. As quatro categorias preservam campos enquanto a pessoa navega; o salvamento conjunto é explícito e há indicador de alterações não salvas. Validação de campo oculto abre a categoria correspondente e move o foco para o campo. Controles ficam desabilitados durante o salvamento, incluindo processamento de logotipo.

GET devolve version, uma impressão SHA256 do conteúdo autorizado do perfil e da organização. PUT exige expectedVersion. Esta versão é controle de concorrência por conteúdo, não uma credencial e não um contador de eventos. O hash inclui a organização, identidade e todos os campos persistidos de clinic_settings.

O comando mantém configure+rename no servidor e o contexto transacional/RLS. Obtém o bloqueio de agenda e bloqueios das linhas de organização/configuração, relê o perfil e compara a versão antes de qualquer mutação. Renomeação e onboarding usam o mesmo bloqueio de agenda. O retorno inclui o perfil salvo dentro da mesma transação, evitando adotar uma versão de outra edição em um GET posterior.

Conflito obsoleto devolve HTTP409/code stale_clinic_profile. A interface preserva o rascunho e exige recarga explícita antes de tentar novamente; a consequência de descartar o rascunho fica descrita. Outros conflitos, como reduzir funcionamento sobre consulta futura, conservam seu motivo e não são confundidos com versão obsoleta. Se a atualização do ambiente falhar após persistir, a interface informa que o salvamento já ocorreu.

## Verificação

- 40 testes unitários/integração passaram em 32,15s.
- Integração específica reforçada passou em 3,91s: duas propostas simultâneas geram um sucesso e um409; versão ausente é400; versão de outra organização é rejeitada; renomear por outro comando invalida a versão; edição fresca funciona; redução de funcionamento com consulta futura é409 de negócio e não altera a versão.
- 18 E2E passaram em 1,3m. Duas regressões reforçadas passaram em 19,2s, com dois editores, rascunho preservado, recarga explícita, validação em categoria oculta, largura320 e resposta real autorizada retida para conferir controles durante o salvamento.
- O teste de latência remove o interceptador somente depois de entregar a resposta real. Uma falha intermediária dessa limpeza foi corrigida sem fabricar respostas nem enfraquecer as verificações.
- 3 PWA passaram em 13,5s. Build e db:check passaram. A consulta npm audit atual retornou zero vulnerabilidades.
- Sem nova migration: o esquema continua com 50; a restauração anterior continua sendo evidência do mesmo esquema. Não houve alteração de RLS ou uso de credenciais de proprietário na execução.

## Compatibilidade e limites

Clientes do PUT de configurações precisam enviar expectedVersion obtida pelo GET atual. Cliente antigo sem versão recebe400 e deve recarregar o aplicativo. O frontend do repositório foi atualizado junto.

Somente as quatro categorias do perfil foram reunidas neste lote. A central ampla de configurações com entradas autorizadas para equipe, assinatura, auditoria e outros módulos continua no escopo; não foram criadas abas vazias. Configurações de outros módulos e edição concorrente de pacientes ainda requerem seus próprios critérios. Não há alegação de V1.2 concluída, auditoria independente completa, homologação ou produção.
