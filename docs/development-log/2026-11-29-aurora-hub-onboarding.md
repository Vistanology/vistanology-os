# Aurora — hub, onboarding e revisão adicional do Messenger

Base e883a2d. Central OS ganhou lançador real do Vista Saúde para estabelecimentos habilitados, acessos recentes locais filtrados pela lista autorizada e símbolo original vetorial aurora-symbol.svg (água, luz, natureza). Não há aplicativos futuros simulados; o lançador direciona ao seletor existente.

Onboarding em superfície dedicada, sem sidebar/navegação operacional ou formulário de convite. Busca por especialidade mantém seleções, inclui opções customizadas e permite múltiplas escolhas. Incluir opção existente seleciona a opção canônica; nomes customizados são persistidos pela mesma transação do passo, sem criar funcionários falsos. A jornada testa retomar após reload e confere no backend a persistência de Fisioterapia/Pilates demonstrativo.

Regressão adicional revelou uma corrida no Messenger: uma mensagem podia aparecer pela atualização enquanto a resposta de envio ainda estava pendente; a busca digitada nesse intervalo era limpa pela resposta tardia. Corrigido por snapshot da geração de busca no envio e verificação da geração nas leituras/erros. Teste agora segura resposta real de POST já persistido e confirma preservação da busca. Sem resposta fabricada ou relaxamento de asserções.

Verificação: 8 E2E passaram em 44,3s; 3 PWA em 12,8s; 2 regressões específicas do Messenger passaram em 16,2s após guarda adicional de erro. Lint/typecheck/build/db:check passaram. Nenhuma migration nova. 37 unitários/integração passaram no último lote de backend, que não foi alterado aqui.

Edge em vista_dev: 40 fotos na galeria progressiva (30 de cenários Horizonte/Aurora em escala 2, 10 de fixtures E2E em escala 1). Captura em 10 larguras sem overflow clínico, com cabeçalhos 60/64px; onboarding dedicado também fotografado nas duas aparências. Efeito vetorial inspecionado nas capturas, sem inversão de cores. Nenhuma etapa foi submetida em vista_dev durante as capturas.

Primeira amostra exploratória de performance em performance/exploratory-browser.json: 4 contextos, contagens de requisições, DOMContentLoaded, troca de clínica, p95 de respostas concluídas e estimativa de heap do navegador. Servidor Vite local aquecido; não é benchmark de carga, não mede SQL/worker nem volumes médios/grandes, e não comprova prontidão produtiva.

Pendências: hierarquia de convênios, espera, paginação/agregação financeira, configurações com concorrência protegida, jornada pública e shell global. Depois auditoria aprofundada, volumes representativos, todas as interfaces/estados/temas e galeria/ZIP finais. A diretiva permanece parcial.
