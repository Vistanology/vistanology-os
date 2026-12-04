# Contrato web

A integração usa a API pública versionada `/api/public/v1/clinics/:slug/reception`. `POST /start` abre a conversa, `POST /messages` recebe a capacidade, chave UUID de idempotência e ação, e `POST /view` retorna a reserva, prazo, apresentação financeira, histórico e relógio do servidor. As origens permitidas e o vínculo do canal são verificados no servidor. Um site futuro deve usar as mesmas APIs por um caminho autorizado para a sua origem.

O painel faz login via sessão da Vistanology e usa as APIs de agenda, Vista Pay e atendimento humano concedidas à organização. O endpoint que simula recebimento existe apenas na execução local de teste e verifica a conversa e a cobrança sintéticas. Sua resposta 202 indica entrada na fila. O worker ainda precisa consultar o provedor local e persistir o recebimento.
