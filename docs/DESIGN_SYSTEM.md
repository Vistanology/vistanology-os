# Sistema visual Vistanology · V1.1

## Identidades

Vistanology OS usa água, luz e superfícies translúcidas na entrada e na central pessoal. Vista Saúde usa superfícies brancas, linhas discretas, densidade de operação e verde-azulado como orientação. O agendamento público recebe logotipo e cor da clínica publicada.

As marcas vetoriais em apps/web/public/vistanology-mark.svg e vista-saude-mark.svg foram construídas para este projeto. A primeira combina lente de água, folha e V; a segunda identifica o cuidado em saúde. Os ícones de navegação são Lucide, com licença ISC registrada no lockfile. A imagem institucional já existente foi preservada.

## Tipografia e comparação

Source Sans 3 Variable é servida pelo próprio aplicativo. A operação foi comparada com Segoe UI sobre o mesmo dashboard e os mesmos dados, nas capturas comparisons/source-sans-3.png e comparisons/segoe-ui.png. Source Sans 3 mantém uma linguagem coerente entre plataforma e clínica, com maior abertura das formas; Segoe UI continua como fallback. Esta é uma decisão técnica revisável pelo fundador, não uma imposição de identidade definitiva.

Títulos usam peso e escala, sem famílias decorativas. Horários e valores usam números tabulares. Textos auxiliares foram escurecidos após revisão das capturas. Não há declaração de certificação WCAG; a validação com tecnologia assistiva continua pertencendo à homologação.

## Contratos visuais

| Elemento | Regra | Fonte |
|---|---|---|
| Texto / superfícies | Tinta #233746, fundo #f5f7fa, superfície #fff, linha #e2e9ed | renaissance.css |
| Ação principal | Verde-azulado #177988; ações secundárias brancas com contorno | renaissance.css |
| Hierarquia | Título do módulo, filtros contextuais, conteúdo, ações; criação/configuração como ação secundária | clinic.tsx e módulos |
| Sidebar | Grupos por tarefa e permissão; ícone, rótulo e seleção textual; recolhimento por conta | clinic-navigation.tsx |
| Celular | Até cinco destinos inferiores; demais módulos em diálogo; detalhes financeiros e conclusão em superfícies próprias | clinic-navigation.tsx, finance-table.css, reception-workflow.css |
| Estados | Texto acompanha a cor; vazio, carregamento, erro e sucesso usam linguagem humana | módulos React |
| Diálogos | Elemento dialog modal, Escape, foco nativo e fechamento protegido durante operações | agenda.tsx, finance.tsx, reception.tsx |
| Grade | Tempo vertical, duração proporcional, faixa fora de trabalho hachurada, intervalos e horário atual | agenda-timeline.tsx, agenda-week.tsx |
| Financeiro | Tabela no desktop, registros com rótulos no celular, valores e caixa separados | finance.tsx |
| Mensagens | Conversas e conteúdo em duas áreas no desktop; navegação entre áreas no celular | communication.tsx |
| Foco / movimento | Contorno visível de 3 px; ícones decorativos ocultos de leitores; redução de movimento respeitada | renaissance.css |

## Uso e limites

Os componentes operam sobre contratos reais da API. Não criar indicadores decorativos ou botões sem operação. Não usar cor como único sinal. Manter autorização no servidor; esconder navegação não substitui a verificação do vínculo e da permissão.

A faixa da agenda descreve o trabalho local; a seleção de horários consulta também conflitos e regras do servidor. Uma área branca na grade não promete disponibilidade. O arraste abre a confirmação de reagendamento e não grava diretamente.

A revisão automatizada usa nove larguras. Em tabelas e calendários, a rolagem fica dentro do componente. Capturas completas preservam os conteúdos e podem exibir a barra fixa na altura do viewport original.
