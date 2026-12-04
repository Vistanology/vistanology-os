# Prontidão operacional

1. Separar infraestrutura de piloto de estações de desenvolvimento. Usar proxy público em TLS e gateway restrito, com API, PostgreSQL e workers em rede privada.
2. Configurar identidade e segredos por organização, backups cifrados, teste real de restauração e regras de rotação. Validar as permissões efetivas após migrar.
3. Medir latência, disponibilidade, atrasos de fila e divergências. Revisar retenção de logs, consentimento, exclusão e resposta a incidentes com a titular.
4. Definir canário, desligamento da automação, recuperação da Inbox e procedimento de rollback compatível com ledger e migrations aditivas.
5. Obter evidência ponta a ponta de checkout, callback, assinatura Meta, pagamento, expiração, devolução e atendimento humano no ambiente autorizado.

Custos potenciais incluem hospedagem e TLS gerenciados, banco e backup, monitoramento, taxas da InfinitePay e mensageria Meta conforme uso. A infraestrutura comercial precisa de autorização própria.
