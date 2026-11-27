# Fase 08 · Financeiro administrativo

- 21 testes de integração com PostgreSQL 18.7. A conclusão criou a obrigação sem reconhecer caixa. Dois registros concorrentes com a mesma chave mantiveram um único lançamento. Os testes cobriram duas parcelas, estorno, desconto, saldo e acesso negado à recepção.
- Duas jornadas Playwright com Edge, em 1440 e 390 px. O cenário lançou 40 e 60 reais e exibiu o saldo atualizado. Capturas em `desktop-financeiro.png` e `mobile-financeiro.png`.
- Lint, typecheck, build, migrations e auditoria npm passaram localmente. As migrations 0027 e 0028 preservam a separação entre obrigação, recebimento e situação administrativa do convênio.
- As transições administrativas de convênio e a configuração de adiantamento estão implementadas. A validação de ponta a ponta corresponde ao cenário particular acima.
