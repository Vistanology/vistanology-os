# Regras operacionais

| Área | Regra aplicada |
|---|---|
| Agenda | Reservas internas, públicas, retornos e antecipações usam o mesmo inventário. Expediente, fuso, intervalos semanais, exceções, ausências, folga sequencial, duração e habilitação de convênio são validados no comando. O PostgreSQL protege contra sobreposição de um profissional em clínicas diferentes. |
| Aprovação | Mudanças na escala semanal, intervalos, férias e duração podem ser bloqueadas, aplicadas imediatamente ou enviadas para revisão. A decisão preserva o histórico e revalida o vínculo e os agendamentos atingidos. |
| Reserva pública | A clínica escolhe serviços e profissionais publicados. Reservas pendentes ocupam a vaga até a aprovação, rejeição ou expiração. O paciente gerencia apenas a reserva da própria credencial e a confirmação de presença é independente. |
| Lista de espera | O original fica protegido até um aceite válido. A oferta expira e o próximo candidato pode receber uma oportunidade. O aceite e a redistribuição dependem do worker e do banco. |
| Recepção | A chegada entra na fila do profissional e gera aviso. O profissional registra início e fim. Depois do check-in, a reserva conserva o histórico de recepção e suas alterações conflitantes são rejeitadas. |
| Retorno | A indicação gera solicitação que a recepção confirma. A natureza administrativa acompanha o pedido. A sinalização de retorno médico para exames exige revisão humana. |
| Convênios | Operadora, plano, profissional e procedimento determinam elegibilidade e condições administrativas. A reserva grava os parâmetros aplicáveis ao atendimento. O estado de faturamento é independente do caixa. |
| Financeiro | Atendimento concluído gera obrigação. Recebimentos, ajustes e estornos são lançamentos próprios. Pagamentos de assinatura usam o domínio comercial. |
| Relatórios | O primeiro instante do mês no fuso da clínica inicia o período. A geração cria uma versão. Reprocessamento autorizado cria uma nova versão. O caixa é calculado pela data efetiva do lançamento. |
| Comunicação | Mensagens internas exigem participação na conversa. Notificações respeitam destinatário, estabelecimento e preferências. A recuperação e as exportações exigem acesso próprio e geram auditoria. |

As transições verificadas estão na [evidência integrada](../reports/phase-12/verification.md). O documento fundador preserva a evolução planejada.
