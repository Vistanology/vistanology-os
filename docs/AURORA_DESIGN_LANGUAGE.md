# Vistanology Aurora Design Language

## Direção

A OS reúne identidade pessoal e ambientes com desenho original. Vista Saúde usa densidade controlada, alta legibilidade e estados administrativos explícitos. O Control Center usa navegação e indicadores próprios. A reserva pública tem etapas e estados próprios. A [galeria da Aurora](../reports/v1.2-aurora-final/index.html) reúne essas composições nos dois temas.

## Implementado e revisto

- Clínica com cabeçalho único 64px desktop/60px mobile; OS fora do contexto clínico, seletor pesquisável e conta/aparência no menu.
- Agenda semanal agrupada, cronologia mobile, detalhe por seleção e escala diária 1/1,6/2,4px por minuto com posição inicial útil.
- Estação própria, recepção compacta, conclusão em etapas e prévia civil de retorno.
- Messenger com histórico independente, compositor em linha própria, datas no fuso e controles de resposta tardia.
- Pacientes em tabela responsiva, ordenação/paginação globais e detalhe administrativo autorizado.
- OS: símbolo vetorial original aurora-symbol.svg, lançador real de Vista Saúde e acessos recentes deste navegador. As composições de fundo continuam usando o asset próprio existente; marcas de terceiros não foram copiadas.
- Onboarding dedicado com seleção pesquisável, múltipla e customizada, persistida ao continuar.

## Aparência e tipografia

aurora-theme.css define canvas, superfícies, texto, ação, bordas de controle, foco e estados Light/Night. appearance.js aplica preferência do navegador antes de estilos/React. Automático segue o sistema, manual persiste localmente; não há sincronização entre dispositivos ou armazenamento de dados privados.

Comparação real em reports/v1.2-aurora/accessibility/typography.html e typography.png: Source Sans 3 incorporada, Segoe UI e Arial do Windows, mesmos textos e medidas. Source e Segoe mantiveram o título em uma linha e Arial em duas. Source Sans 3 foi mantida como decisão técnica revisável pela densidade e distinção dos números, sem atribuir essa escolha ao fundador. Licença acompanha artefato.

Movimento respeita prefers-reduced-motion. Tokens de texto/estado testados em contraste≥4,5:1 e bordas de campo≥3:1; isso não certifica todas as combinações ou tecnologia assistiva.

## Ainda em desenvolvimento

Refinamento artístico em múltiplos ciclos, todas as quatro superfícies e todos os módulos nas duas aparências. Não usar a presença de tokens ou uma captura bonita como aceite funcional ou artístico integral.
