# Lista de espera e convites — 30/11/2026

CreateInvitation saiu do rodapé global da clínica. O destino Convidar pessoas aparece pela permissão organization.invite, independente de team.manage. A equipe continua em seu destino próprio. Novas jornadas desktop/mobile usam cargo customizado com apenas visualização e convite, persistem convite real e conferem recusa HTTP 403 após revogar a permissão.

A lista de espera ganhou busca literal e filtro de situação no servidor, páginas de 50, contexto de estratégia/prazos e registro em diálogo próprio. Cada entrada distingue paciente/serviço/profissional autorizado, horário confirmado, desejado e inclusão. Ofertas apresentam horário, validade e estimativa ancorada no relógio retornado pelo servidor. A estimativa não remove tokens nem determina o aceite; o PostgreSQL continua sendo a autoridade.

Ofertas ativas ficam em offers e histórico em offerHistory. A classificação expirada é calculada no PostgreSQL mesmo antes da atualização do worker; histórico não recebe token acionável. Ofertas só são retornadas para entradas da página autorizada. Nomes profissionais vêm do helper existente que exige clinic.professionals.view; a interface não amplia essa permissão.

## Revisão e limites

Uma execução detectou incompatibilidade ao misturar histórico no array de ofertas ativas: dois testes transacionais existentes falharam. O contrato foi corrigido com offerHistory separado, preservando as asserções originais de vencedor único, consulta garantida e redistribuição. Os 39 testes passaram depois da correção. Não houve alteração nos comandos SQL de aceite, encadeamento ou disputa.

A busca também seleciona os próximos 100 agendamentos confirmados disponíveis para registro; bookingHasMore indica explicitamente o excedente. Não há promessa de snapshot entre requisições. Histórico por entrada ainda precisa de avaliação com volume representativo. A V1.2 permanece parcial.

## Verificação final do lote

39 testes em 27,82s, 16 E2E em 1,1m e duas regressões reforçadas em 25,7s passaram. Estas registram um pedido pela equipe e comparam horário solicitado/preservado diretamente no PostgreSQL. Um seletor de teste ambíguo entre confirmação e carregamento foi corrigido para a mensagem exata, mantendo as verificações de persistência.

3 PWA em 13,8s, lint, typecheck, build e db:check passaram. Nenhuma migration nova após 0049; restauração anterior com 50 migrations permanece válida para o mesmo esquema.
