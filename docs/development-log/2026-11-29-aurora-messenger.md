# Aurora — Vista Messenger

Base 84078fd. Módulo extraído de communication.tsx para messenger.tsx. Implementado histórico com scroll independente, compositor fixo em sua linha, busca de conversas, agrupamento por data no fuso da clínica e navegação mobile. Nova conversa fecha o formulário após persistir. Nenhum recibo ou presença foi inventado.

Corrigida corrida na paginação/retorno de envio: geração de conversa e de busca, cancelamento de leitura, guarda de resposta e deduplicação por ID. Trocar a conversa não aplica resposta de outra; alterar busca invalida paginação anterior sem deixar controles presos em busy. Envio conserva idempotência do servidor.

Testes: 36 unitários/integração passaram em 18,62s; 6 E2E em 39,9s, incluindo 2 novos casos de rede com resposta verdadeira do PostgreSQL atrasada durante A→B (sem conteúdo fabricado), busca e envio subsequente; 3 PWA em 12,8s. Lint/typecheck/build/db:check passaram. Capturas night das fixtures em e2e/desktop e mobile/messenger.png.

Galeria progressiva ampliada para 30 capturas, 22 do cenário Horizonte e 8 de jornadas; pares comparáveis continuam apenas a semana desktop/mobile. Modal e filtro verificados em Edge. Não é entrega final V1.2.

Handoffs consolidados; histórico anterior preservado em development-log. Próximo módulo: pacientes. Demais requisitos continuam no aceite.
