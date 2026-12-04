# Atualização do threat model

| Ameaça | Defesa Phase 01 | Risco residual |
|---|---|---|
| Bypass de sinal | Trigger do banco centraliza política e nega confirmação nova com sinal pelo caminho legado, atendimento administrativo e escrita direta do runtime. Aprovação manual valida motivo. | Aprovação de reservas criadas anteriormente respeita o snapshot/decisão anterior. Vista Pay exigirá permissão e prova separadas. |
| Apropriação de capacidade | Sessão aleatória registrada com validade e canal sob RLS forçado, HMAC com finalidade por operação, hash de gestão em vez de bearer persistido, escopo da reserva e retorno sem cache. Revogação/expiração impedem reemissão. | O cliente precisa tratar sessão e token como segredos. HTTPS e política de storage permanecem condições da implantação. |
| Disputa e vazamento entre organizações | RLS existente, FKs de tenant e exclusão profissional global. Conflito responde de forma genérica. | O próprio inventário informa indisponibilidade sem explicar sua origem. |
| Exaustão de inventário | Limite HTTP existente e limites transacionais de 3 retenções ativas por sessão, 5 por rede e 50 por estabelecimento. TTL isolado de reagendamentos. | Validar identidade de rede em proxy confiável, NAT, políticas de volume e defesa distribuída antes da homologação. Os limites são sintéticos. |
| Corrida no vencimento e pagamento tardio | Tempo do banco, transição condicional após locks e limpeza recuperável. Operação privada de teste tem grant exclusivo do proprietário do schema. | Conciliação, transferência bancária, prova do provedor e estorno dependem de Vista Pay. |
| PII em log e observabilidade | HTTP retorna campos autorizados e o tratamento de erro não imprime payload, hash de operação nem cabeçalhos de sessão. Dados sintéticos no ambiente local. | A revisão de retenção, logs de proxy, trilha externa e controle de abuso faz parte do checklist de homologação. |

A [referência da Phase 00](../05-security-threat-model.md) continua aplicável a auth, papéis, CSRF, LGPD, dados sensíveis, fornecedores e restauração.
