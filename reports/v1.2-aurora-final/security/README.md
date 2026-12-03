# FIN-I — revisão de engenharia local

| ID | Gravidade | Área e condição | Impacto | Correção e prova | Estado |
|---|---|---|---|---|---|
| AUR-I-01 | Média | Seletor de estabelecimentos, Escape com pesquisa preenchida | O navegador limpava a busca e deixava o operador no diálogo | Fechamento nativo explícito e anúncio de busca vazia. `tests/browser/accessibility.spec.ts` cobre o fluxo e o retorno do foco | Corrigido em Edge desktop e mobile |
| AUR-I-02 | Média | Restauração, cenário com contas de organizações distintas | A prova anterior só exercitava o contexto vazio e poucas contagens | `npm run db:verify-restore` compara vínculos, direitos, avisos, histórico e outbox, além dos totais anteriores. Exercita escopo permitido, organização cruzada e contexto vazio como `vista_app` | Verificado na restauração local |
| AUR-I-03 | Baixa | Recepção, transmissão SSE aberta durante suspensão ou logout | A suíte anterior provava emissão do evento, com uma lacuna para revogação no meio do fluxo | Nova regressão em socket real. As verificações existentes encerram o stream na próxima leitura e a sessão revogada também recebe 401 em nova conexão | Controle confirmado |
| AUR-I-04 | Indeterminada | Dependências, auditoria apenas com cache local | Advisories atuais precisam de fonte externa | `npm audit --offline --json` listou 557 dependências e zero ocorrências, mas o cache local não forneceu uma resposta de advisories | Verificação atualizada pendente |

## Fronteiras verificadas

`node --import tsx scripts/aurora-assurance.ts` conecta com as credenciais efetivas de API e worker. Ambas têm `NOSUPERUSER`, `NOBYPASSRLS` e nenhum direito de assumir `vista_migrate`. O catálogo confirmou 63 tabelas com RLS e FORCE RLS e acesso às três projeções `SECURITY DEFINER` do Hub restrito a `vista_app`, com `search_path` fixo. A consulta registra apenas agregados e privilégios.

A revisão de código percorreu guardas de sessão, origem e contexto nas rotas clínicas, autorização global, seleção do titular nas projeções do Hub, acesso de participante no Messenger, permissões de relatório/exportação e revalidação no SSE. A suíte PostgreSQL cobre contexto ausente e cruzado em conexão reaproveitada, vínculos removidos, assinatura suspensa, chaves entre vínculos e cargos, acesso público, recuperação de senha, relatórios em fuso local e ações idempotentes. Os casos concorrentes exercitam reserva, oferta, chegada, edição, aceite de convite, recebimento e reivindicação pelo worker. A cobertura é baseada nos caminhos enumerados e nos casos automatizados do repositório.

## Worker e recuperação

`dev:local` iniciou API, worker e web. O PID do worker foi confirmado como filho desse supervisor e teve a saída forçada uma vez. O supervisor registrou a perda, iniciou outro worker após três segundos e voltou a informar os três processos ativos. Após Ctrl+C, o PostgreSQL permaneceu ativo, os três filhos encerraram e 3001/5173 ficaram livres. Antes da prova, a fila registrou 133 futuros e zero prontos, atrasados e falhas. Em leitura posterior, 125 futuros e zero nas demais condições. O tempo e o processamento normal avançaram entre as leituras. A operação usou o modo de simulação e o supervisor é local.

A restauração ampliada preservou 4 organizações, 30 pacientes, 213 agendamentos, 9 obrigações, 14 vínculos, 4 direitos de produto, 6 avisos, 185 eventos, 56 migrations e 63 tabelas FORCE RLS. O histórico de notificações de recepção estava vazio no momento da cópia. O dump e o hash permanecem na pasta privada indicada pelo comando.
