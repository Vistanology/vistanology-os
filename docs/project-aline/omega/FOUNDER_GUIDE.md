# Guia do fundador

Abra a [agenda pública local](http://127.0.0.1:5173/aline/) e escolha procedimento, data e horário. Use nome e telefone sintéticos. Na pré-reserva, aguarde o Pix simulado, clique em **Simular pagamento** e acompanhe a confirmação. Abra **Recepção da clínica** e peça atendimento.

Abra o [painel restrito da equipe](http://127.0.0.1:5173/aline/?equipe=1). A conta é `aline-equipe@vista-demo.test`. A senha sintética se encontra no arquivo privado `%LOCALAPPDATA%\VistanologyOS\dev\demo-password.txt`. Abra **Agenda**, confira o compromisso e teste reagendamento e cancelamento. Em **Vista Pay**, confira o recebimento. Em **Recepção**, encontre a conversa, assuma e responda. A mensagem deve aparecer na recepção pública.

Para restabelecer o ambiente local, use `npm run db:aline-demo` e `npm run dev:local`. Em terminal separado, defina `$env:VISTA_SIMULATED_ONLY='1'` e execute `npm run dev:pay`. O modo sintético é obrigatório para a apresentação.

Próxima ação externa. Rotacione os segredos expostos no painel responsável e rode a [sonda Meta](META_SETUP.md) com novos valores. Separe a autorização de mensagem de teste da autorização do checkout de R$ 1,00.

Confira as [evidências visuais e métricas](../../../reports/project-aline-omega/README.md) antes do aceite com a Aline.
