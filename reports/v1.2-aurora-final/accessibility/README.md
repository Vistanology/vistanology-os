# FIN-I — acessibilidade local

## RC Gate — axe-core e avaliação assistiva

O axe-core 4.14.1 executou 48 verificações em 12 telas no Edge, cruzando 1440 × 900, 390 × 844, Light e Night. A primeira rodada apontou nomes acessíveis divergentes do texto visível e ARIA em um marcador decorativo da agenda. O menu da conta e os botões do seletor agora derivam seus nomes do próprio conteúdo. Os controles da clínica, cartões da agenda móvel e modalidades públicas conservam seus textos visíveis nos nomes acessíveis. A linha de horário atual é decorativa para tecnologias assistivas. A repetição final retornou zero violações nas regras executadas. Consulte `axe-results.json` para as telas e variantes.

O critério de foco, Escape, retorno de foco, movimento reduzido e reflow permanece coberto pelas jornadas locais. O helper de automação do Windows não respondeu e a ponte de navegador não disponibilizou uma sessão isolada do Edge. Zoom real a 200%, Narração/NVDA e teclado virtual em aparelho físico não foram verificados. O checklist manual acompanha a entrega. O axe-core examina regras automatizáveis e esta amostra não estabelece conformidade integral.

Edge em 1440 e 390 px. `tests/browser/accessibility.spec.ts` verifica abertura por Enter, permanência do foco fora dos controles de fundo, Tab e Shift+Tab, Escape a partir de busca preenchida, retorno do foco ao acionador, indicador visível e transições em movimento reduzido. O seletor agora anuncia o resultado vazio em uma região de status. A regressão passou nos dois perfis de dispositivo após a correção.

A suíte PWA verifica navegação inicial por teclado, temas, cache e ausência de rolagem horizontal global em dez larguras. As jornadas Edge usam papéis acessíveis para preencher busca, calendário, tabelas e modais. A largura CSS é uma prova de reflow. Zoom real do navegador, teclado físico móvel, leitores de tela e auditoria integral de todos os pares de cores ainda exigem avaliação própria. WCAG 2.2 AA permanece a referência.

No fechamento, dez pares sólidos por tema foram calculados a partir dos tokens em `aurora-theme.css` com luminância relativa sRGB e a razão `(L1 + 0,05) / (L2 + 0,05)`. Em Light, os oito pares textuais ficaram entre 5,12:1 e 11,59:1 e os dois pares de foco/borda entre 3,44:1 e 4,78:1. Em Night, as faixas foram 5,16:1 a 12,88:1 para texto e 3,83:1 a 10,96:1 para foco/borda. A amostra cobre texto, ações, estados e controles sobre fundos sólidos. As capturas do Control Center e o diálogo móvel de finalização também foram abertos para inspeção visual.
