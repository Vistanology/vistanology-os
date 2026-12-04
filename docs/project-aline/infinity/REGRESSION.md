# Regressão Infinity

Base `fe27d67`. Os testes com PostgreSQL e Edge usam `vista_test` pelo executor npm com bloqueio. A restauração usa uma base isolada. Os resultados finais, os commits e as validações verificadas ficam no [checkpoint](CHECKPOINT.json).

## Banco e permissões

- Base vazia e base histórica migraram para 79 versões com 86 tabelas FORCE RLS.
- A restauração isolada reproduziu as contagens da origem. As 222 linhas históricas de agendamento são idênticas ao backup aprovado por comparação integral.
- O papel `vista_app` não insere autorizações. `vista_pay` reserva trabalho pela função protegida e não atualiza diretamente a tabela de autorizações. O acesso à função de ingresso anterior ficou revogado.
- A base local contém zero conexões comerciais InfinitePay ativas e zero intenções comerciais aprovadas.
- `npm audit` relatou zero alertas. A busca pelas sequências completas das duas chaves em 1.290 arquivos do checkout, relatórios e builds retornou zero ocorrências.

## Suítes

Lint, TypeScript, builds Optical e Aline, checagem Drizzle e restauração passaram. A integração teve 81/81 testes, o Edge teve 44/44 jornadas e a PWA teve 3/3. O Edge revisou a central de integrações junto com a jornada de sinal, atendimento humano, reagendamento e cancelamento. As 97 capturas anteriores regravadas pela regressão foram restauradas byte a byte. Os 176 artefatos preliminares conservaram o inventário SHA-256 do checkpoint.

## Limites

A homologação comercial requer a aprovação por operação. O ensaio Meta utiliza transporte simulado. Contenção de longo prazo, métricas de campo, integração real do site da Aline e operação assistida continuam pendentes.

A revisão visual expôs conversas que ainda aguardavam sinal após recebimento verificado. A mudança corrige o estado e preserva atendimentos humanos ativos. A suíte PostgreSQL e a jornada do demonstrador foram repetidas com a correção.
