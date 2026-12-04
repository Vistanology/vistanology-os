# Impacto nos fluxos legados

| Caminho avaliado | Resultado esperado e proteção |
|---|---|
| POST público Aurora | Reutiliza o núcleo de criação. Sinal positivo impede diretamente a inserção nova. Serviço sem política mantém forma de retorno, idempotência original e aprovação conforme clínica ou convênio. |
| POST administrativo, retorno e SQL de execução | Todos gravam na mesma tabela protegida e adquirem o mesmo intervalo. Procedimento com sinal positivo exige retenção, sem exceção financeira de equipe. Procedimento com avaliação pode ser marcado pela equipe quando a regra de sinal permite. |
| Aprovação, presença e check-in | Aprovação administrativa recusa `payment_hold`. Presença e check-in requerem agendamento já confirmado. |
| Reagendamento e espera | Regras legadas operam sobre reservas do seu escopo. Gestão da pré-reserva usa capacidade própria. Novos movimentos disputam a exclusão GiST, inclusive em outro estabelecimento. |
| Cancelamento e expiração | Administração pode cancelar pendência ativa conforme autorização prévia, respeitando prazo do banco. O worker preserva a expiração manual antiga e acrescenta retirada das retenções. |
| Mudança de procedimento, preço ou elegibilidade | A associação ao procedimento e ao tenant permanece imutável em `appointment`. Novas gravações consultam configuração atual. Termos, aprovação herdada e dados de registros antigos são preservados. |
| Comunicação e UI | Aviso simulado diferencia solicitação manual e retenção. Na agenda, recepção e resumo Optical, apenas rótulo/estado e disponibilidade das ações foram adaptados. Identidade visual, assets, CSS, navegação, dashboard, PWA e Laboratório Aero permanecem na base Optical. |

A retirada de uma retenção pode dar origem a uma oportunidade normal de lista de espera. O inventário e as regras da espera voltam a validar a vaga antes do aceite. O histórico anterior de origem é inferido pela capacidade pública conhecida na migration. A trilha do legado não permite reconstruir com certeza a origem de todas as capacidades já revogadas.
