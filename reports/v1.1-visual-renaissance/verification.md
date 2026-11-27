# Visual Renaissance · verificação do primeiro incremento

A linha de base aad0387 passou por 30 integrações reais PostgreSQL, quatro jornadas Edge e duas provas da PWA em 27/11/2026.

O primeiro incremento reconstrói o shell e acrescenta navegação por permissões, painel operacional, nova central, login, grade diária por profissional e indicadores de recepção e financeiro. As sete capturas intermediárias na pasta after foram feitas no Edge sobre vista_dev. Typecheck, lint e build passaram.

Depois da reconstrução da navegação, quatro jornadas Edge passaram e os dois testes da PWA passaram, incluindo nove larguras. A regressão identificou e corrigiu seletores ambíguos em Retornos e o percurso de acesso ao financeiro mobile. Os testes mantêm as operações de domínio verificadas anteriormente.

A V1.1 continua em desenvolvimento. Calendário semanal, financeiro em tabela, composição de recepção, enriquecimento demonstrativo e refinamento das demais superfícies seguem abertos.
