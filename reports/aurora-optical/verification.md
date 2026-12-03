# Aurora Optical · Verificação da primeira integração

A base da integração é o HTML `Vistanology-Aurora-Optical (1).html`. A [galeria](index.html) coloca o protótipo e a aplicação lado a lado em 1440 × 900 e 390 × 844, nos temas Aero Dia e Aurora Noite. São 26 pares de capturas.

## Apresentação e dados

- As regras do HTML que definem os botões glossy, orbes, cartões, topbar, sidebar, grade e ambientação ficam em `apps/web/src/optical/reference.css`. O CSS fica restrito ao workspace e tem um limite explícito para as telas de operação existentes. A integração reutiliza a geometria do SVG do protótipo com a marca prismática de quatro pétalas.
- A Central consulta os vínculos, aplicativos autorizados, agenda pessoal, notificações e atividade da conta. O seletor pesquisa estabelecimentos ativos com Vista Saúde e dá acesso à gestão de vínculos. Os cargos exibidos vêm do vínculo da conta.
- O dashboard usa as APIs de recepção, retornos, horários, financeiro, agenda e avisos, sujeitas às permissões existentes. A fila e a distribuição do dia reagem ao fluxo de recepção. As barras semanais contam agendamentos confirmados no fuso da clínica. As conclusões de atendimento vêm da recepção. As ações de atendimento continuam nos módulos que já implementam as regras de operação.
- O Laboratório Aero aplica as preferências do navegador à sessão aberta. O arquivo exportado contém tema e controles de aparência. As capturas mostram a configuração usada na comparação, com 9 px de vidro e 25% de brilho.
- A referência traz registros internos fictícios e indicadores de exemplo. A integração exibe o que existe na demonstração sintética autorizada. O protótipo foi aberto em contexto isolado do Edge, com saída de rede bloqueada. As credenciais e cookies da sessão autenticada ficaram no contexto do Aurora.

## Resoluções

O [registro da varredura](verificacao.json) mede os limites de elementos, a rolagem horizontal e a altura dos diálogos. São 17 combinações por tema nas quatro superfícies mensuradas, de 320 × 568 a 3840 × 2160. A cobertura inclui 844 × 390 em paisagem, 1024 × 768, e os dois lados do ponto de mudança da sidebar em 1100 e 1101 px.

Nas primeiras passagens, a verificação identificou estouro no cabeçalho intermediário, compressão da lista Agora e limites incorretos do Laboratório em tamanhos estreitos. As correções reorganizaram os controles e as listas nos pontos de quebra. O Edge precisou estabilizar as unidades dinâmicas do viewport após o redimensionamento para a leitura da altura do diálogo.

## Reprodução

Execute com o ambiente local ativo e o HTML disponível.

```powershell
node scripts/optical-visual-check.mjs 'C:/Users/csarn/Downloads/Vistanology-Aurora-Optical (1).html'
```

O aceite visual é pessoal. A primeira integração cobre as seis superfícies autorizadas. As capturas de mobile são produzidas no navegador e a regressão separada usa emulação do Edge.

## Regressão técnica

- PostgreSQL e API: 46 de 46 testes de integração aprovados. A verificação de migrations passou e as suítes de navegador aplicaram migrations somente em `vista_test`.
- Edge: a passagem integral executou 40 casos. Foram aprovados 33 na primeira passagem. Os sete casos inicialmente afetados pelo fechamento do seletor e do menu, nomes acessíveis, estado vazio e navegação móvel passaram nas reexecuções focadas. As asserções dessas jornadas foram preservadas.
- PWA: três testes aprovados na reexecução final. A checagem de tipografia verifica Segoe UI Variable nas superfícies Optical e Source Sans 3 na Agenda existente. A verificação inclui cache offline, preferência de tema e navegação por teclado.
- Lint, TypeScript e build executados localmente.
- Os valores do gráfico semanal conferiram com a API da agenda nos quatro perfis de captura.
- Banco local, API, worker e web ativos. A verificação de saúde da API retornou `ok`.
