# Aurora — convênios por operadora e plano

Base a01d82a. Hierarquia por operadora → plano → procedimento/profissional/condições. Plano aparece uma única vez na navegação, regras ficam no detalhe selecionado. Busca sem distinção de acentos; estados vazios; valores, prazo, atividade e autorização visíveis. Contagens calculadas numa passagem pelas regras. Diretório e busca ficam protegidos durante edição, com cancelamento explícito.

Cadastro de operadora permanece aberto até criar plano; depois o formulário fecha após persistir. Nenhuma validação de elegibilidade externa ou integração TISS foi simulada como real. Operação, seleção e comandos do backend preservados.

10 E2E passaram em 45,1s. Duas jornadas novas criam operadora/plano, cadastram uma condição com autorização, editam 150,50→175,00 e conferem exatamente 17500 centavos persistidos no PostgreSQL, sem duplicar plano. Filtros/estado vazio também testados. Após fechamento automático/ajuste gramatical, as duas regressões passaram em 14,6s. 3 PWA passaram em 11,8s; lint/typecheck/build/db:check passaram. Backend de domínio e migrations não mudaram neste lote.

Galeria progressiva tem 42 capturas; duas novas fixtures de convênio. Ainda faltam refinamentos extensos, financeiro/espera/configurações/público/shell global, testes de volume e auditoria completa. Próximo: corrigir paginação/agregação financeira e limite 200 do índice de reservas.
