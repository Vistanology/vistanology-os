# Demonstração local da Aline

Abra [Agendamento](http://127.0.0.1:5173/aline/) e [Painel da equipe](http://127.0.0.1:5173/aline/?equipe=1) em abas separadas. O cenário usa a clínica sintética `vista-aline-demo`, um catálogo próprio e pagamentos sem valor.

1. Inicie atendimento e escolha Cuidado facial.
2. Consulte uma data útil, selecione um horário e informe dados sintéticos. O sinal e o prazo vêm da agenda.
3. Aguarde Pix simulado e selecione Simular pagamento. A aplicação espera o worker consultar o simulador e gravar a confirmação transacional.
4. Entre no painel com `aline-equipe@vista-demo.test`. A senha sintética está em `%LOCALAPPDATA%/VistanologyOS/dev/demo-password.txt`.
5. Selecione a mesma data na agenda e confira a reserva e seu sinal no Vista Pay. Use Reagendar ou Cancelar horário na reserva.
6. Na aba de atendimento, solicite a equipe. No painel, abra a conversa, assuma e envie uma resposta. Retomar automação devolve a conversa à recepção virtual.

Para recriar a preparação local, execute `npm run db:aline-demo`, `npm run dev:local` e, em outro terminal, `npm run dev:pay` com `VISTA_SIMULATED_ONLY=1`. O seed é aditivo, e `npm run build:aline-demo` gera a interface em `dist/aline-demo`. A URL do site público da Aline exige uma integração autorizada em ordem separada.

O checkout real da InfinitePay, dados reais de pacientes e envio de WhatsApp externo não fazem parte desse cenário. Nenhum asset do site publicado foi importado.
