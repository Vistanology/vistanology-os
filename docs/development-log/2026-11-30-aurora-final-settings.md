# FIN-C — Central abrangente de configurações

30/11/2026. Base eb39cc1. Ordem Aurora integral preservada. Lote funcional local; avaliação final, acessibilidade ampliada e auditoria permanecem obrigatórias.

## Entrega

SettingsCenter reúne destinos existentes, selecionados pelas permissões reais retornadas pelo servidor. Perfil mantém Identidade (nome/marca), Contato, Agenda (fuso/expediente/intervalo) e Regras de atendimento. A central acrescenta acessos para catálogo, escalas, retornos, espera, convênios, financeiro, equipe/cargos/permissões, chat, avisos, auditoria, publicação online, conta/sessões e assinatura. Categorias que dependem de permissão não são mostradas sem ela. Sem direito de editar perfil, a central apresenta apenas acessos disponíveis e não requisita nem monta o formulário protegido. Assinatura usa autorização comercial independente.

Cada entrada abre o módulo canônico. Não há cópia de formulário financeiro, de plano, de profissional, de preferência de aviso, de segurança ou de assinatura. Nenhum novo endpoint, tabela ou privilégio foi criado. O endpoint de perfil continua exigindo configureClinic+rename.

## Rascunho e concorrência

As categorias indicam rascunho individualmente. Em stale_clinic_profile, consultar a versão atual não troca data.version/key nem preenche os campos. Valores diferentes ficam destacados e a comparação completa é expansível. A pessoa pode revisar, adotar a versão consultada mantendo os campos e salvar explicitamente, ou recarregar descartando. O servidor volta a recusar se alguém editou entre consulta e envio. Logo indefinido preserva o atual no servidor, explicitamente indicado; imagem preparada/removida continua uma decisão do formulário.

FormData é capturado antes de desabilitar o formulário e atualizado em mudanças; não é lido do DOM durante renderização. Isso evita comparação vazia enquanto campos estão desabilitados. Um único ponto de escrita continua enviando as quatro categorias. Conflito de expediente não é tratado como versão obsoleta e não impede corrigir/reenviar campos válidos.

Enquanto há escrita/consulta em andamento, navegação do aplicativo é bloqueada. Com rascunho, sair por sidebar, atalhos especializados, conta, central, troca de clínica, assinatura ou logout exige descarte explícito em confirmação nativa. Cancelar preserva o formulário. Fechar/recarregar a página recebe proteção beforeunload. Notificação do service worker também respeita a guarda. Fechar contexto da clínica só é registrado após aceitar a troca, evitando evento de saída falso ao cancelar. Não há persistência de dados de formulário em local/sessionStorage.

## Validação

44 unitários/integração passaram em47,70s;30 E2E completos em3,0min;3 PWA em16,4s. Após compactar a comparação e ajustar a mensagem de erro,6 E2E focados passaram em50,7s e o teste de integração de configurações passou novamente. Lint/typecheck/build/db:check aprovados; JS475,75kB/130,81kB gzip. Restauração52 migrations/63 FORCE RLS aprovada, demo principal4 organizações/30 pacientes/206 agendamentos/8 obrigações. SHA256 privado8E6B929A0D85DCB7166418EB8DFB57DD43CFF629E6BA7188258AF0EEC3145B68.

Cenários: consulta mantendo telefone; nome permanece antigo até edição manual; nova mudança de endereço após consulta gera segundo409; nova consulta não preenche endereço automaticamente; revisão e salvamento preservam nome/endereço/telefone pretendidos; sinalização por categoria; cancelamento de saída para conta, online e central; navegação bloqueada durante resposta de escrita real retida; retorno ao módulo canônico depois de salvar. Uma recepção sem privilégios não recebe formulário de perfil nem links de convênio/equipe/financeiro/assinatura. Não foram removidas as verificações anteriores de recarregar, validação em categoria oculta ou ausência de overflow320px.

Quatro capturas focadas settings-*.png em desktop-light/mobile-light, Edge, fixtures sintéticas persistidas em vista_test, escala1. Inspeção das capturas motivou reduzir a comparação inicialmente longa; a versão final destaca diferenças sem eliminar a conferência completa. Não representa a galeria Light/Night final. Logs locais .tools/aurora-settings-*.log. Releitura pelo mesmo agente não substitui FIN-I.

Próxima tarefa: FIN-D, Vistanology Control Center com shell próprio e diagnóstico operacional read-only atual. Não limpar eventos futuros. Aurora continua parcial, sem RC e sem nova versão.
