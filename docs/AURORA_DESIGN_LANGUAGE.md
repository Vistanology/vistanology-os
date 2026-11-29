# Vistanology Aurora Design Language

## Direção

A OS reúne identidade pessoal e ambientes: céu, água, refração e natureza com desenho original. O Vista Saúde é uma superfície de trabalho de alta legibilidade, densidade controlada e estados administrativos explícitos. A administração global e a reserva pública terão composições próprias.

## Decisões implementadas inicialmente

- Clínica: um cabeçalho de 64px no desktop e 60px no mobile; navegação OS fora do contexto clínico.
- Seletor pesquisável em diálogo, sheet no mobile; apenas ambientes efetivamente disponíveis.
- Agenda semanal: intervalos simultâneos agrupados em largura útil, lista dos pacientes acessível por teclado; sem reduzir colunas individuais a textos truncados.
- Agenda mobile: faixa de dias e sequência cronológica; detalhes pelos mesmos comandos autorizados.
- Agenda diária: escala 1/1,6/2,4 px por minuto, cabeçalho fixo, rolagem interna e posição inicial do próximo atendimento.

## Ainda em desenvolvimento

Aurora Light/Night/automático implementados em aurora-theme.css. Tokens semânticos de canvas, superfícies, conteúdo, ação, borda de controle, foco e estados; componentes anteriores passam a consumi-los. appearance.js síncrono aplica preferência do navegador antes do carregamento de estilos/React; opção automática responde ao sistema, manual persiste localmente, inclusive sem sessão. Sem armazenamento de dados privados; não há sincronização de aparência entre dispositivos.
 
Comparação tipográfica em reports/v1.2-aurora/accessibility/typography.html e typography.png, produzida em Edge com Source Sans 3 incorporada, Segoe UI e Arial do Windows. Mesmos textos e medidas: Source Sans 3 e Segoe mantêm o título em uma linha, Arial ocupa duas. Source Sans 3 preserva densidade e boa distinção dos números na tabela; mantida como escolha técnica revisável para a operação. Não atribuir essa escolha ao fundador.

Materiais e assets institucionais, hub OS completo e quatro superfícies independentes ainda precisam de refinamento. Validar todos os módulos nas duas aparências antes de concluir o lote B.

Movimento deve respeitar prefers-reduced-motion. Transparência nunca pode comprometer contraste. Não copiar materiais ou código de referências externas.
