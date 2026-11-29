# Aurora — Pacientes Pro, primeiro lote

Base 41a2b53. Tabela responsiva substitui lista larga; no mobile, os mesmos registros usam linhas compactas sem duplicar DOM. Ações de detalhe/edição e importação CSV/XLSX preservadas. Detalhe com cadastro e agendamentos autorizados; limite herdado de 100 agendamentos explicitado, sem prontuário ou dados de outra clínica.

Paginação já real de 50 passa a expor página/quantidade/há mais. Ordenação no PostgreSQL por nome ascendente, descendente ou cadastro recente, com ID de desempate. Filtro seguro por nome, identificador, e-mail e telefone normalizado (mínimo 3 dígitos); % continua literal, sem wildcard. Ordenação valida enum no servidor. Troca de página leva ao topo para não manter usuário no fim da página antiga.

Teste novo em PostgreSQL com 61 registros: 50 + 11 sem duplicatas; ordenação global, cadastro recente, contato e isolamento mesmo com o proprietário nas duas clínicas. 37 unitários/integração passaram em 17,78s. Oito jornadas E2E passaram em 44s, incluindo dois testes novos de paginação, ordenação, busca, detalhe/histórico e largura 320 no mobile. Suíte longa continua verificando importação real.

Pacientes Pro ainda parcial: novos filtros de vínculos/convênio e detalhe administrativo completo de retornos/financeiro exigem contratos e autorização específicos. Não renderizar abas vazias para aparentar completude. Edição concorrente de cadastros permanece para revisão de engenharia, sem alegar proteção já implementada.

Próximo: onboarding dedicado e hub OS; depois convênios/espera/financeiro/configurações/público, benchmarks, auditoria e galeria final conforme diretiva.
