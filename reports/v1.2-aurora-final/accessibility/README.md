# FIN-I — acessibilidade local

Edge em 1440 e 390 px. `tests/browser/accessibility.spec.ts` verifica abertura por Enter, permanência do foco fora dos controles de fundo, Tab e Shift+Tab, Escape a partir de busca preenchida, retorno do foco ao acionador, indicador visível e transições em movimento reduzido. O seletor agora anuncia o resultado vazio em uma região de status. A regressão passou nos dois perfis de dispositivo após a correção.

A suíte PWA verifica navegação inicial por teclado, temas, cache e ausência de rolagem horizontal global em dez larguras. As jornadas Edge usam papéis acessíveis para preencher busca, calendário, tabelas e modais. A largura CSS é uma prova de reflow. Zoom real do navegador, teclado físico móvel, leitores de tela e auditoria integral de todos os pares de cores ainda exigem avaliação própria. WCAG 2.2 AA permanece a referência.
