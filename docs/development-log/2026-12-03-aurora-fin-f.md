# FIN-F — revisão operacional

Base funcional `febd159`. Em `19929c8`, a regressão integral pós-históricos passou 34/34 no Edge e as suítes locais passaram a compartilhar um bloqueio de execução antes de preparar `vista_test`.

## Correções

- Recepção. Ao trocar de data, ações e linhas do recorte anterior somem imediatamente. A fila é reapresentada depois da resposta correspondente à data escolhida. A reconexão da transmissão atualiza a fila mesmo se eventos tiverem chegado durante a interrupção.
- Dashboard. Uma atualização ao vivo cancela a leitura anterior da recepção, para impedir que uma resposta mais antiga desfaça a atualização.
- Implantação. As seis etapas ficam visíveis com as anteriores marcadas como salvas e foco no título ao avançar. A conclusão oferece links para os módulos reais de cadastro de serviços e organização da equipe.

## Revisão por operação

| Cenário | Prova exercitada |
|---|---|
| Proprietário, recepção, gerência, financeiro, medicina, odontologia e fisioterapia | Entradas reais no Edge com vínculos, cargos, serviços e permissões no PostgreSQL. A estação própria abre para as três especialidades e o menu financeiro abre para o cargo delegado. |
| Profissional multiempresa, operador e visitante anônimo | Jornadas de troca Cali/Miss Fortune, ativação e auditoria globais e reservas públicas concorrentes. |
| Onboarding, catálogo e equipe | Seis etapas, retomada após recarga, inclusão e persistência de especialidades, cadastro de serviço e aprovação de alteração da escala. |
| Agenda | Dia, semana e mês com filtros e detalhes. Reagendamento e conflito de ocupação entre clínicas são exercitados na integração. |
| Recepção, estação, retorno | Atraso controlado de resposta ao trocar a data, chegada, início, conclusão guiada e recomendação recebida. A integração verifica idempotência de chegada e as opções de data e modalidade. |
| Pacientes, cadastro e importação | Pesquisa e paginação, ficha administrativa, financeiro por paciente e edição concorrente. Importação CSV e XLSX verificada na integração. |
| Espera, convênios e caixa | Horário original preservado, expiração e concorrência, planos e elegibilidade cadastrada, saldo filtrado em várias páginas, recebimentos e estornos registrados. |
| Conversas, notificações e relatórios | Busca, resposta atrasada e troca de conversa, privacidade por participante, histórico do Hub, fechamento por competência e três formatos de exportação exercitados. |

A prova por cargos usa somente fixtures sintéticas. O ajuste da fixture removeu uma segunda inserção de perfil profissional já feita pelo gatilho do PostgreSQL. A rodada inicial também encontrou o limite de login por IP compartilhado. A suíte limpa apenas o contador de loopback em `vista_test` antes de iniciar cada papel sintético, como nas demais jornadas de navegador.

As capturas da revisão por cargos aguardam o carregamento das visões. A clínica sintética começa sem obrigações. O financeiro deve mostrar totais e estado vazio. O exercício de recebimentos existentes e paginação está na jornada financeira separada.
