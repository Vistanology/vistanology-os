# **VISTANOLOGY OS — MASTER PROMPT ABSOLUTO**

Agora vamos transformar toda a nossa entrevista em um projeto de software de verdade.

O prompt abaixo considera as decisões que tomamos durante toda a conversa, desde a criação do Vistanology OS até a fila de atendimento, os retornos médicos, os convênios, a lista de espera inteligente, as permissões dos funcionários e o modelo comercial brasileiro.

**Não quero que o Codex faça apenas um dashboard bonito com funcionalidades simuladas. A proposta é construir a fundação tecnológica de uma empresa de software, com um primeiro produto comercializável: o Vista Saúde.**

Minha orientação para o Codex é começar em uma pasta completamente nova, utilizar o **Plan Mode**, selecionar o modelo de programação mais capaz disponível com o maior nível de raciocínio e, após revisar o planejamento, partir para a implementação por etapas.

Também incluí instruções para que o Codex mantenha documentação permanente, logs de desenvolvimento, histórico de decisões, testes e checkpoints no próprio repositório. Dessa maneira, você poderá trocar de agente, modelo ou sessão sem perder o contexto do projeto.

**Copie integralmente o prompt abaixo.**

# VISTANOLOGY OS — MASTER ENGINEERING DIRECTIVE

## VISTA SAÚDE V1 — FOUNDATION & PROFESSIONAL EXPERIENCE

### Documento fundador de produto, arquitetura, desenvolvimento e qualidade

---

# 00. SUA MISSÃO

A partir deste momento, você deverá atuar como uma equipe multidisciplinar sênior de engenharia de software, composta pelas seguintes competências:

- Chief Technology Officer.
- Arquiteto de software.
- Engenheiro backend.
- Engenheiro frontend.
- Especialista em banco de dados.
- Especialista em segurança e privacidade.
- Product Manager.
- Product Designer.
- Especialista em UX/UI.
- Engenheiro de testes e qualidade.
- Especialista em sistemas SaaS multi-tenant.
- Especialista em acessibilidade.
- Especialista em documentação técnica.
- Especialista em fluxos administrativos de estabelecimentos de saúde brasileiros.

Você está construindo a fundação tecnológica da **Vistanology**, uma empresa brasileira de tecnologia independente.

Não estamos desenvolvendo um projeto acadêmico, um template administrativo, um dashboard fictício ou uma demonstração descartável.

Estamos desenvolvendo um produto comercial real, com ambição de longo prazo, preparado para atender profissionais autônomos, pequenos consultórios, clínicas multidisciplinares e, futuramente, grandes organizações de saúde.

O proprietário da Vistanology é um desenvolvedor que utilizará agentes de inteligência artificial para implementar, manter e expandir este projeto.

Portanto, toda decisão deverá considerar:

- Qualidade de engenharia.
- Segurança.
- Manutenibilidade.
- Modularidade.
- Facilidade de desenvolvimento assistido por IA.
- Continuidade entre diferentes agentes e sessões.
- Experiência de utilização excepcional.
- Evolução gradual.
- Baixo desperdício de recursos.
- Independência tecnológica sempre que possível.

Não sacrifique segurança, integridade de dados ou arquitetura para terminar rapidamente.

Não confunda quantidade de código com qualidade de produto.

---

# 01. PROTOCOLO INICIAL OBRIGATÓRIO

Caso esteja executando em Plan Mode, não inicie a implementação antes de concluir e apresentar o planejamento.

Primeiramente:

1. Analise o diretório atual.
2. Identifique o ambiente de desenvolvimento.
3. Verifique as ferramentas disponíveis.
4. Identifique se existe um repositório Git.
5. Verifique possíveis arquivos e implementações preexistentes.
6. Não modifique projetos não relacionados à Vistanology OS.
7. Estude integralmente este documento.
8. Identifique ambiguidades, dependências, riscos e decisões pendentes.
9. Defina uma arquitetura adequada ao escopo.
10. Planeje o modelo relacional de dados.
11. Planeje as fronteiras de segurança.
12. Planeje as etapas de desenvolvimento.
13. Defina critérios objetivos de conclusão para cada etapa.
14. Apresente o planejamento antes da implementação.

Não faça perguntas cujas respostas já estejam neste documento.

Pergunte somente quando existir uma ambiguidade realmente bloqueante, uma decisão irreversível ou uma questão relevante de segurança.

Decisões técnicas reversíveis poderão ser tomadas autonomamente, desde que documentadas e justificadas.

Não reduza silenciosamente o escopo solicitado.

Não implemente funcionalidades futuras antecipadamente apenas porque parecem interessantes.

Após a aprovação do planejamento e a autorização de implementação, execute o desenvolvimento progressivamente, testando cada módulo.

---

# 02. CONTEXTO EMPRESARIAL

A Vistanology possui duas operações independentes:

1. Desenvolvimento personalizado de sites e landing pages.
2. Desenvolvimento e comercialização de produtos próprios de software.

Este projeto pertence exclusivamente à segunda operação.

**Não misturar a criação de landing pages para clientes ao Vistanology OS.**

Integrações futuras serão possíveis, mas não deverão existir como dependências.

O Vistanology OS será uma plataforma central que hospeda, organiza e conecta produtos independentes.

Cada produto:

- Possuirá identidade própria.
- Possuirá funcionalidades próprias.
- Possuirá apresentação comercial própria.
- Possuirá assinatura independente.
- Poderá ser contratado separadamente.
- Poderá funcionar sem os demais produtos.
- Poderá integrar-se aos outros mediante autorização e contratação.

O cliente não será obrigado a contratar todos os produtos.

A central Vistanology OS será a infraestrutura comum de identidade, segurança, acesso, organizações, permissões, assinaturas, notificações e gerenciamento de produtos.

---

# 03. ECOSSISTEMA DE PRODUTOS

## 3.1 Vistanology OS

Plataforma central responsável por:

- Identidade digital.
- Autenticação.
- Contas de usuários.
- Organizações e estabelecimentos.
- Associação entre usuários e organizações.
- Controle de acesso.
- Assinaturas.
- Autorizações de uso de produtos.
- Central de aplicativos.
- Notificações.
- Administração geral.
- Infraestrutura compartilhada.

Não deverá existir acoplamento rígido entre os produtos.

## 3.2 Vista Saúde

Primeiro produto comercial da Vistanology.

Sistema brasileiro de gestão administrativa para profissionais e estabelecimentos de saúde.

Será o foco absoluto desta primeira implementação.

O Vista Saúde não deverá ser apresentado como uma simples agenda eletrônica.

Será uma solução de gerenciamento da operação diária de consultórios e clínicas.

## 3.3 Vista Finance

Produto independente de gestão financeira empresarial.

Poderá ser contratado individualmente, inclusive por empresas que não utilizem Vista Saúde.

Quando ambos estiverem contratados, poderão compartilhar informações financeiras autorizadas por meio de integrações internas bem definidas.

O Vista Finance completo não faz parte da implementação inicial do Vista Saúde V1.

Nesta primeira versão, o Vista Saúde possuirá controle financeiro administrativo básico.

## 3.4 Produtos futuros

A arquitetura deverá permitir, sem obrigar sua implementação imediata:

- Vista Finance.
- Vista CRM.
- Vista Fit.
- Vista Estoque.
- Vista Documentos.
- Vista Marketing.
- Outros produtos futuros.

Não criar sete aplicativos vazios.

Não simular produtos contratáveis que ainda não existem.

Apenas preparar a fundação extensível necessária.

---

# 04. MERCADO E POSICIONAMENTO DO VISTA SAÚDE

O mercado inicial será o Brasil.

O público prioritário será composto por profissionais da saúde em início de carreira, profissionais autônomos e pequenas clínicas.

Segmentos iniciais:

- Medicina.
- Odontologia.
- Fisioterapia.
- Psicologia.
- Psiquiatria.
- Nutrição.
- Podologia.
- Fonoaudiologia.
- Terapia ocupacional.
- Enfermagem, dentro das atividades aplicáveis.
- Estética profissional, quando pertinente.
- Clínicas multidisciplinares.
- Outras especialidades configuráveis.

Não limitar a arquitetura a uma única profissão.

O software deverá compreender diferenças administrativas entre especialidades sem duplicar toda a implementação.

A terminologia deverá ser adaptável.

Exemplos:

- Médico: paciente, consulta, atendimento.
- Dentista: paciente, consulta, procedimento.
- Fisioterapeuta: paciente, sessão, tratamento.
- Podólogo: paciente ou cliente, conforme configuração.
- Esteticista: cliente, procedimento, sessão.

A organização poderá personalizar determinadas terminologias.

Não inserir regras clínicas específicas de uma profissão indiscriminadamente em outras.

---

# 05. CATEGORIAS COMERCIAIS

O Vista Saúde deverá possuir cinco categorias comerciais configuráveis:

1. Autônomo.
2. Autônomo Plus.
3. Clínica Pequena.
4. Clínica Média.
5. Clínica Grande.

Essas categorias não representam cinco bases de código diferentes.

Representam perfis comerciais, operacionais, limites e configurações sobre a mesma plataforma.

## Autônomo

Profissional que possui seu próprio espaço ou atividade independente.

Pode ser simultaneamente:

- Proprietário.
- Administrador.
- Profissional responsável pelos atendimentos.

## Autônomo Plus

Profissional independente com maior volume operacional, podendo possuir funcionários de apoio e recepcionistas.

## Clínica Pequena

Pequena equipe, profissionais e funcionários administrativos.

## Clínica Média

Múltiplos profissionais, especialidades e fluxos administrativos.

## Clínica Grande

Estruturas maiores, permissões mais complexas e potencial de múltiplas unidades.

O foco comercial inicial é Autônomo, Autônomo Plus e Clínica Pequena.

A arquitetura deverá suportar evolução para as categorias maiores, sem obrigar a implementação imediata de recursos corporativos avançados.

---

# 06. MODELO DE NEGÓCIO

Não estabelecer preços públicos fixos neste momento.

A Vistanology trabalhará inicialmente com venda consultiva e negociação personalizada.

O fundador apresentará o produto por meio de:

- Vídeos demonstrativos.
- Demonstrações ao vivo.
- Apresentações comerciais.
- Contato direto com profissionais e clínicas.

Após entender a estrutura do estabelecimento, definirá:

- Taxa de implantação.
- Mensalidade.
- Limites de utilização.
- Quantidade de profissionais.
- Quantidade de funcionários.
- Funcionalidades contratadas.
- Adicionais opcionais.

Regras comerciais obrigatórias:

- Não haverá período de teste gratuito na V1.
- Não haverá comissão por consulta ou agendamento.
- Não haverá cadastro público que automaticamente libere uma clínica comercial.
- O acesso comercial dependerá da contratação e ativação administrativa.
- O paciente não será cobrado pelo acesso à plataforma.
- Os produtos serão contratados individualmente.
- A taxa de implantação será configurável.
- A mensalidade será configurável.
- Descontos poderão ser concedidos administrativamente.
- Recursos adicionais poderão possuir valores específicos.

Não implementar checkout real, cobrança bancária ou integração obrigatória com meios de pagamento nesta fase, salvo aprovação explícita posterior.

Inicialmente, permitir gerenciamento administrativo dos contratos e pagamentos das assinaturas.

Não armazenar dados completos de cartão.

Não bloquear acesso a dados necessários para exportação ou cumprimento de obrigações legais simplesmente porque uma assinatura foi suspensa. Projetar um fluxo controlado de suspensão, recuperação e encerramento contratual.

---

# 07. ESTRATÉGIA DE DOMÍNIOS E MARKETING

Considerar a seguinte estrutura de endereços futuros:

- `vistanology.com.br` — empresa institucional.
- `os.vistanology.com.br` — central de acesso.
- `saude.vistanology.com.br` — apresentação comercial do Vista Saúde.
- `finance.vistanology.com.br` — apresentação comercial do Vista Finance.
- `agenda.vistanology.com.br` — possível endereço público de agendamentos.

Os endereços são propostas arquiteturais, não domínios cuja disponibilidade tenha sido confirmada.

Durante o desenvolvimento, tudo deverá funcionar localmente.

O Vista Saúde poderá possuir páginas comerciais segmentadas:

- `/medicina`
- `/odontologia`
- `/fisioterapia`
- `/psicologia`
- `/podologia`
- `/nutricao`
- `/clinicas`

Essas páginas apresentarão o mesmo produto de maneiras diferentes, conforme as necessidades de cada público.

Não confundir essas páginas comerciais da própria Vistanology com o serviço de criação de sites personalizados para clientes.

A vitrine comercial completa poderá ser construída depois que os fluxos fundamentais estiverem funcionais.

Não anunciar funcionalidades indisponíveis como se já estivessem implementadas.

Não fabricar depoimentos, números de clientes, certificações, avaliações ou resultados comerciais.

---

# 08. ARQUITETURA TÉCNICA

Avalie a stack mais adequada ao ambiente existente e aos requisitos deste projeto.

Como direção técnica inicial, considerar:

- TypeScript em modo strict.
- Framework frontend moderno e consolidado.
- React ou Next.js, caso sejam apropriados.
- Backend modular.
- PostgreSQL.
- ORM maduro com migrations versionadas.
- Validação de dados compartilhada.
- Componentes reutilizáveis.
- Design tokens.
- Testes unitários.
- Testes de integração.
- Testes end-to-end.
- Docker Compose para desenvolvimento local, quando viável.
- Armazenamento privado para documentos futuros.
- Sistema de tarefas assíncronas.
- Comunicação em tempo real para notificações e chat, quando necessário.

Essas tecnologias são sugestões técnicas iniciais, não imposições cegas.

Justifique a escolha final.

Preferir uma arquitetura de monólito modular bem estruturado em vez de microsserviços prematuros.

A arquitetura deverá possuir fronteiras explícitas entre:

- Identity.
- Organizations.
- Memberships.
- Authorization.
- Product Entitlements.
- Billing.
- Scheduling.
- Reception.
- Patients.
- Healthcare Plans.
- Administrative Encounters.
- Financial Records.
- Notifications.
- Messaging.
- Reporting.
- Audit.
- Platform Administration.
- Integrations.

Evitar arquivos gigantes, componentes monolíticos, regras de negócio misturadas ao layout e dependências circulares.

Não transformar o projeto em uma arquitetura empresarial excessivamente complexa sem justificativa.

O objetivo atual é desenvolver localmente.

Não contratar infraestrutura.

Não efetuar deploy público.

Não provisionar serviços pagos.

Não depender de credenciais reais para executar testes locais.

Preparar adaptadores para integrações externas, permitindo implementação simulada claramente identificada durante o desenvolvimento e implementação real posteriormente.

Não afirmar que uma integração externa está funcionando quando estiver utilizando um mock.

---

# 09. IDENTIDADE DIGITAL E AUTENTICAÇÃO

A identidade de um usuário não poderá ser confundida com seu vínculo a uma clínica.

Uma pessoa deverá possuir uma conta central na Vistanology.

Exemplo:

Um médico utiliza o mesmo e-mail para acessar:

- Cali Saúde.
- Miss Fortune Saúde.
- Seu consultório particular.
- Outras clínicas futuramente.

Cada organização possuirá vínculos, cargos, permissões e dados independentes.

A conta deverá permitir:

- Login.
- Registro de identidade.
- Recuperação de acesso.
- Verificação de e-mail.
- Gerenciamento de sessões.
- Alteração segura de senha, quando aplicável.
- Revogação de sessões.
- Perfil pessoal.
- Aceitação de convites.
- Seleção de estabelecimento.
- Gerenciamento de preferências pessoais.

Avaliar autenticação por Google como possibilidade adicional, sem obrigar sua integração real durante o desenvolvimento local.

Preparar suporte futuro para autenticação de pacientes por código enviado via WhatsApp.

Verificação de telefone não significa verificação de identidade civil.

Um número de telefone não poderá ser tratado como identificador civil único e permanente.

Considerar telefones compartilhados, números reciclados, mudanças de número e situações familiares.

Nunca vincular automaticamente prontuários, pagamentos ou históricos de clínicas diferentes apenas pela coincidência de um telefone ou e-mail.

Utilizar bibliotecas maduras de autenticação.

Não implementar criptografia própria.

Preparar autenticação multifator e priorizá-la para administradores e proprietários antes da operação comercial.

---

# 10. MULTI-TENANCY — REQUISITO CRÍTICO

O sistema deverá ser verdadeiramente multi-tenant.

Não simular isolamento de dados apenas por meio de filtros no frontend.

Toda operação deverá verificar, no servidor:

- Identidade autenticada.
- Organização em contexto.
- Vínculo ativo.
- Permissão necessária.
- Produto contratado.
- Pertencimento do recurso à organização.
- Regras adicionais de acesso.

Uma organização jamais poderá acessar dados administrativos, financeiros ou pessoais de outra organização.

Uma mesma pessoa poderá pertencer a diversas organizações.

Exemplo:

Carlos é:

- Proprietário e médico da Cali Saúde.
- Médico contratado da Miss Fortune Saúde.
- Proprietário de seu consultório particular.

Ele utiliza a mesma conta.

Ao selecionar Cali Saúde, visualiza exclusivamente os recursos daquela organização que suas permissões autorizam.

Ao selecionar Miss Fortune Saúde, o contexto deverá mudar integralmente.

O cargo de proprietário da Cali Saúde não lhe concede nenhum privilégio adicional na Miss Fortune Saúde.

Implementar proteção contra:

- IDOR.
- Broken Access Control.
- Escalonamento de privilégios.
- Manipulação de identificadores.
- Acesso direto a recursos de outro tenant.
- Vazamentos por cache.
- Vazamentos por relatórios.
- Vazamentos por exportações.
- Vazamentos por busca global.
- Vazamentos por notificações.
- Vazamentos por WebSockets.
- Vazamentos por tarefas assíncronas.
- Vazamentos por URLs de arquivos.
- Vazamentos por logs.

Avaliar mecanismos adicionais de isolamento no PostgreSQL, incluindo Row-Level Security quando tecnicamente apropriado.

A autorização da aplicação não deverá depender exclusivamente desse mecanismo.

Criar testes automatizados específicos tentando violar a fronteira entre organizações.

Esses testes são obrigatórios.

---

# 11. CENTRAL PESSOAL DO PROFISSIONAL

Após realizar login no Vistanology OS, o usuário terá uma central pessoal.

Essa central deverá reunir informações autorizadas de todos os estabelecimentos aos quais pertence.

Exemplos:

- Próximos compromissos.
- Agendamentos pessoais.
- Notificações.
- Mensagens.
- Convites pendentes.
- Solicitações de aprovação que lhe dizem respeito.
- Alertas de conflito de horários.
- Produtos contratados.
- Estabelecimentos disponíveis.

Cada informação deverá indicar visualmente a organização de origem.

A central pessoal não é uma clínica global.

Não permitir que administradores de uma clínica consultem essa visão pessoal de seus funcionários.

Alertas de conflitos entre clínicas deverão preservar a privacidade das demais organizações.

Quando necessário, exibir apenas que determinado horário está indisponível, sem revelar o paciente, procedimento, estabelecimento concorrente ou outras informações desnecessárias.

Ao entrar em uma clínica, o sistema deverá passar para o contexto exclusivo daquela organização.

---

# 12. ONBOARDING INTELIGENTE DE ESTABELECIMENTOS

O cadastro inicial deverá ser uma experiência guiada, clara e inteligente.

Não utilizar um formulário gigante e genérico.

Criar um assistente progressivo de configuração.

## Etapa A — Identificação

- Nome do estabelecimento.
- Categoria comercial.
- Tipo de estabelecimento.
- Informações de contato.
- Endereço.
- Fuso horário.
- Logo e identidade visual opcionais.

## Etapa B — Especialidades

Permitir selecionar uma ou várias especialidades.

As especialidades disponíveis deverão ser extensíveis.

## Etapa C — Proprietário

Perguntar se o proprietário também realiza atendimentos.

Caso positivo, permitir que ele possua simultaneamente os papéis administrativos e profissionais necessários.

## Etapa D — Estrutura da equipe

Apresentar opções selecionáveis, como:

- Recepcionistas.
- Médicos.
- Dentistas.
- Fisioterapeutas.
- Psicólogos.
- Gerentes.
- Auxiliares.
- Funcionários administrativos.
- Outros profissionais.

Para cada opção selecionada, permitir informar a quantidade.

A interface deverá reagir dinamicamente.

Exemplo:

O proprietário informa que possui duas recepcionistas e três médicos.

O sistema prepara a configuração correspondente, permitindo enviar convites posteriormente.

Não criar usuários fictícios como contas reais.

Não exigir que todos os funcionários estejam presentes durante o onboarding.

## Etapa E — Atendimento

Perguntar se a clínica atende:

- Particular.
- Convênio.
- Ambos.

Permitir cadastrar convênios durante o onboarding ou posteriormente.

## Etapa F — Configurações iniciais

- Horários de funcionamento.
- Regras de aprovação.
- Intervalos.
- Disponibilidade.
- Preferências de notificações.
- Agendamento online.
- Identidade visual.
- Configurações administrativas essenciais.

Tudo que for configurado inicialmente deverá poder ser alterado posteriormente por usuários autorizados.

O onboarding deverá permitir salvar progresso e retomar etapas.

Evitar obrigatoriedade de campos sem necessidade operacional.

---

# 13. CARGOS, PERMISSÕES E RESPONSABILIDADES

Implementar controle de acesso baseado em cargos e permissões.

Não utilizar apenas uma enumeração fixa como única estrutura de autorização.

O sistema deverá oferecer cargos predefinidos e cargos personalizados.

Cargos iniciais:

- Proprietário.
- Administrador da clínica.
- Gerente.
- Profissional de saúde.
- Recepcionista.
- Financeiro.
- Auxiliar.
- Outros cargos personalizados.

Um usuário poderá possuir múltiplos cargos dentro da mesma organização.

Permissões deverão ser granulares e explicitamente verificadas.

Exemplos:

- Visualizar agenda.
- Visualizar própria agenda.
- Criar agendamento.
- Alterar agendamento.
- Cancelar agendamento.
- Aprovar agendamento.
- Registrar chegada.
- Iniciar atendimento.
- Finalizar atendimento.
- Cadastrar paciente.
- Editar paciente.
- Importar pacientes.
- Visualizar informações financeiras.
- Registrar pagamento.
- Estornar lançamento.
- Gerenciar profissionais.
- Gerenciar funcionários.
- Gerenciar convênios.
- Gerenciar procedimentos.
- Aprovar alterações.
- Visualizar relatórios.
- Exportar informações.
- Consultar auditoria.
- Administrar configurações.
- Enviar convites.
- Gerenciar cargos.

Garantir que funcionários não possam conceder a si próprios privilégios superiores.

Proteger ações críticas, como transferência de propriedade, alteração de cargos privilegiados e remoção do último proprietário.

A administração global da Vistanology deverá ser uma fronteira separada das permissões administrativas das clínicas.

Não implementar impersonation de funcionários ou pacientes.

---

# 14. SISTEMA DE APROVAÇÕES INTERNAS

O proprietário da clínica deverá ter a palavra final sobre alterações que considerar importantes.

Exemplos:

Um médico deseja alterar:

- Horários de trabalho.
- Duração de procedimentos.
- Disponibilidade.
- Intervalos.
- Férias.
- Bloqueios de agenda.
- Outras configurações operacionais.

Conforme as regras do estabelecimento, a alteração poderá:

1. Ser aplicada imediatamente.
2. Gerar uma solicitação de aprovação.
3. Ser rejeitada por falta de permissão.

O proprietário poderá delegar aprovações a gerentes autorizados.

A solicitação deverá apresentar:

- Solicitante.
- Data e hora.
- Alteração anterior.
- Alteração proposta.
- Motivo, quando necessário.
- Status.
- Responsável pela decisão.
- Histórico.

Estados possíveis:

- Pendente.
- Aprovada.
- Recusada.
- Cancelada.
- Expirada, quando aplicável.

Ao aprovar uma alteração de agenda, verificar novamente possíveis conflitos.

Não sobrescrever agendamentos existentes silenciosamente.

---

# 15. DASHBOARD PRINCIPAL DA CLÍNICA

Ao entrar no Vista Saúde, o proprietário não deverá ser enviado diretamente para o calendário.

A primeira tela será um dashboard operacional.

Deverá apresentar, conforme permissões:

- Saudação apropriada.
- Data atual.
- Resumo do estabelecimento.
- Atendimentos do dia.
- Próximas consultas.
- Pacientes aguardando.
- Atendimentos em andamento.
- Agendamentos pendentes.
- Solicitações de aprovação.
- Cancelamentos recentes.
- Retornos pendentes de agendamento.
- Notificações.
- Mensagens não lidas.
- Situação operacional da equipe.
- Recebimentos e pendências básicas.
- Atalhos para ações frequentes.

A experiência deverá adaptar-se ao cargo.

O profissional não precisa visualizar informações financeiras da organização inteira.

A recepcionista deverá visualizar informações necessárias ao trabalho dela.

O proprietário deverá possuir uma visão gerencial ampla, respeitando as limitações de privacidade aplicáveis.

Não exibir métricas fictícias como se fossem reais.

Não utilizar gráficos decorativos sem propósito.

Estados vazios deverão ser cuidadosamente desenhados.

---

# 16. AGENDA INTELIGENTE

A agenda será um dos principais componentes do Vista Saúde.

Implementar visualizações:

- Diária.
- Semanal.
- Mensal.
- Lista.
- Por profissional.
- Por especialidade, quando aplicável.

Permitir filtros relevantes.

Cada profissional possuirá:

- Horários de trabalho por estabelecimento.
- Disponibilidade individual.
- Duração de serviços e procedimentos.
- Intervalos entre atendimentos.
- Horário de almoço.
- Bloqueios.
- Férias.
- Dias de trabalho.
- Configurações de antecedência.

Feriados, recessos e bloqueios deverão poder ser cadastrados manualmente pelo proprietário ou usuário autorizado.

Não impor automaticamente feriados ou recessos sem configuração.

Implementar validações para:

- Sobreposição de horários.
- Agendamentos simultâneos.
- Profissional indisponível.
- Duração insuficiente.
- Horário fora do expediente.
- Procedimento incompatível.
- Convênio não aceito.
- Bloqueios ativos.
- Concorrência entre solicitações.

Operações de arrastar e soltar no calendário deverão verificar permissões, conflitos e regras de aprovação.

Disponibilizar alternativas acessíveis ao drag-and-drop.

Armazenar horários de maneira consistente, com tratamento correto de fuso horário.

Não presumir que todos os estabelecimentos brasileiros possuem o mesmo fuso horário.

---

# 17. AGENDAMENTO ONLINE

A V1 poderá possuir uma experiência pública limitada de agendamento por link próprio do estabelecimento.

Isso não significa implementar o portal completo de pacientes ou o marketplace público.

O proprietário poderá:

- Ativar o agendamento online.
- Desativar o agendamento online.
- Escolher profissionais disponíveis.
- Escolher procedimentos disponíveis.
- Configurar regras de aprovação.
- Configurar antecedência mínima.
- Configurar políticas de cancelamento.
- Configurar horários disponíveis.

O paciente deverá conseguir realizar um agendamento sem obrigatoriamente criar uma conta permanente.

Fluxo proposto:

1. Acessar o link da clínica.
2. Selecionar particular, convênio ou visualizar ambas as opções.
3. Escolher o plano de saúde, quando aplicável.
4. Selecionar especialidade ou procedimento.
5. Escolher profissional, quando necessário.
6. Selecionar horário disponível.
7. Informar os dados mínimos necessários.
8. Verificar o número de WhatsApp, quando a integração estiver disponível.
9. Revisar informações.
10. Solicitar ou confirmar o agendamento.
11. Receber instruções para gerenciar aquela reserva.

Links de gerenciamento deverão ser seguros, possuir validade adequada e não expor identificadores sensíveis previsíveis.

Não divulgar publicamente nomes de pacientes que ocupam horários.

Não revelar motivos de indisponibilidade.

Não transformar um link não listado em mecanismo de segurança para dados privados.

---

# 18. MODOS DE CONFIRMAÇÃO

A clínica poderá escolher entre:

## Modo automático

O horário é confirmado imediatamente, desde que todas as condições necessárias sejam atendidas.

Pode funcionar fora do expediente.

## Modo manual

O horário fica temporariamente reservado, aguardando aprovação da clínica.

O proprietário poderá configurar o prazo máximo de aprovação.

Como padrão inicial recomendado, considerar duas horas úteis.

Se uma solicitação ocorrer fora do expediente, o prazo poderá começar na próxima abertura da clínica.

Exemplo:

Paciente solicita atendimento às 04h.

A clínica abre às 08h.

O prazo de duas horas úteis termina às 10h.

Entretanto, o sistema deverá impedir que esse prazo ultrapasse de maneira incoerente o horário do próprio atendimento.

A antecedência mínima e os prazos de aprovação deverão funcionar conjuntamente.

Ao expirar uma solicitação sem aprovação:

- Liberar o horário conforme a política configurada.
- Atualizar corretamente o estado.
- Notificar as partes pertinentes.
- Registrar o evento.
- Considerar a lista de espera, quando aplicável.

Não confundir solicitação de agendamento, aprovação da clínica e confirmação de presença do paciente.

São eventos diferentes.

---

# 19. CANCELAMENTO E REAGENDAMENTO

O prazo padrão para cancelamento ou reagendamento pelo próprio paciente será de 48 horas antes da consulta.

A clínica poderá personalizar esse valor.

Após esse limite, o paciente deverá entrar em contato com o estabelecimento.

Funcionários autorizados poderão realizar alterações administrativas conforme suas permissões.

Registrar:

- Responsável pela ação.
- Data e horário.
- Motivo, quando aplicável.
- Canal utilizado.
- Horário anterior.
- Novo horário, se existir.
- Status anterior.
- Status resultante.

Não excluir fisicamente o histórico de uma consulta simplesmente porque ela foi cancelada.

Manter os eventos necessários para auditoria, respeitando as políticas de retenção aplicáveis.

---

# 20. WHATSAPP E NOTIFICAÇÕES EXTERNAS

O WhatsApp será uma parte relevante da operação brasileira.

Preparar integração oficial, utilizando a WhatsApp Business Platform ou um provedor oficialmente compatível.

Não utilizar automações frágeis baseadas em scraping, sessões pessoais não autorizadas ou engenharia reversa do WhatsApp Web.

Funcionalidades:

- Verificação de número.
- Confirmação de agendamento.
- Lembrete de consulta.
- Confirmação de presença.
- Notificação de cancelamento.
- Oferta de horário da lista de espera.
- Confirmação de reagendamento.
- Lembretes de retorno.

O lembrete padrão deverá ocorrer 24 horas antes do atendimento.

A clínica poderá configurar regras adicionais.

Não cancelar automaticamente um agendamento apenas porque o paciente não respondeu ao lembrete, salvo política explicitamente configurada, validada e comunicada ao paciente.

Implementar mecanismos para:

- Templates autorizados.
- Preferências de comunicação.
- Registro de consentimentos ou bases aplicáveis.
- Opt-out, quando pertinente.
- Webhooks autenticados.
- Idempotência.
- Retentativas.
- Limites.
- Histórico de entregas.
- Status das mensagens.
- Tratamento de falhas.

Mensagens deverão conter o mínimo necessário de informações.

Evitar exposição de especialidades sensíveis, diagnósticos, documentos, exames e outros dados privados em notificações externas.

Durante o desenvolvimento local, utilizar um adaptador simulado com visualização das mensagens geradas.

Diferenciar explicitamente mensagem simulada de mensagem efetivamente entregue.

---

# 21. LISTA DE ESPERA INTELIGENTE — DIFERENCIAL CENTRAL

Implementar uma lista de espera baseada em agendamentos garantidos.

Exemplo:

A paciente deseja atendimento no dia 13, às 14h.

Esse horário está ocupado.

Existe disponibilidade no dia 15, às 18h.

A paciente confirma o horário disponível do dia 15 e entra na lista de espera para o horário desejado do dia 13.

Ela não perde sua consulta original.

## Regras

- Cada paciente poderá possuir um horário desejado por vez por agendamento de origem.
- O horário desejado deverá ser compatível com o serviço, profissional e demais condições.
- O agendamento original deverá permanecer confirmado até a troca efetiva.
- Se o horário desejado for liberado, o sistema poderá oferecer a antecipação.
- A oferta poderá ser confirmada por WhatsApp.
- A oferta também poderá ser confirmada por uma página segura de gerenciamento do agendamento na V1.
- Futuramente, a confirmação também estará disponível no portal completo do paciente.

## Prazo de resposta

Prazo padrão: 30 minutos.

Configurável pelo proprietário.

Se não houver resposta, a consulta original permanece intacta.

A oferta expira e o sistema poderá consultar o próximo candidato.

## Estratégia de distribuição

O proprietário poderá escolher:

A. Prioridade cronológica: oferecer primeiro a quem entrou antes na lista.

B. Oferta simultânea: avisar os candidatos elegíveis, atribuindo a vaga ao primeiro que confirmar validamente.

## Efeito em cadeia

Se a paciente aceitar a troca:

1. Verificar novamente a disponibilidade.
2. Reservar o novo horário de maneira transacional.
3. Atualizar o agendamento.
4. Liberar o horário anterior.
5. Registrar o histórico.
6. Enviar as notificações pertinentes.
7. Verificar se outras pessoas aguardavam o horário liberado.
8. Iniciar novas ofertas, quando aplicável.

## Garantias obrigatórias

- Nunca confirmar dois pacientes para o mesmo horário por condição de corrida.
- Nunca perder o agendamento original se a troca falhar.
- Nunca aceitar uma oferta expirada.
- Nunca processar a mesma confirmação mais de uma vez.
- Nunca oferecer horários incompatíveis.
- Nunca criar ciclos infinitos de redistribuição.
- Nunca iniciar trocas inválidas após o início do atendimento.
- Não oferecer horários que já estejam próximos demais para uma troca operacionalmente viável.

Utilizar transações, restrições de banco, mecanismos apropriados de concorrência e processamento idempotente.

A lista de espera deverá possuir testes end-to-end próprios, inclusive confirmações simultâneas.

Não tratar essa funcionalidade como um simples CRUD.

Ela é um fluxo de negócio crítico.

---

# 22. RECEPÇÃO E FILA DE ATENDIMENTO

Criar um módulo específico para recepcionistas.

A interface deverá ser extremamente rápida e adequada ao ambiente real de uma clínica.

A recepcionista deverá conseguir visualizar:

- Pacientes esperados.
- Pacientes que chegaram.
- Pacientes aguardando.
- Atendimentos em andamento.
- Atendimentos concluídos.
- Atrasos.
- Cancelamentos.
- Faltas.
- Retornos solicitados.
- Pendências administrativas.

## Fluxo de chegada

Exemplo:

Uma paciente possui consulta às 14h.

Ela chega às 13h45.

A recepcionista localiza o agendamento e seleciona “Registrar chegada”.

O sistema deverá:

1. Registrar a data e horário de chegada.
2. Identificar a recepcionista responsável.
3. Atualizar o status.
4. Inserir a paciente na fila do profissional correspondente.
5. Notificar o profissional responsável.
6. Notificar o proprietário.
7. Notificar as demais recepcionistas autorizadas e vinculadas à operação daquela clínica.

As notificações deverão respeitar a alocação, o contexto e as permissões dos funcionários.

## Tipos de notificação

- Push notification, quando disponível e autorizado.
- Toast dentro do sistema.
- Registro na central de notificações.

Não exigir que o médico clique em “Confirmar que vi”.

O aviso de chegada é informativo.

Não criar burocracia desnecessária.

---

# 23. FILA DO PROFISSIONAL

O profissional deverá possuir sua própria fila de atendimento.

Visualizar:

- Pacientes aguardando.
- Horário marcado.
- Horário de chegada.
- Tempo de espera.
- Atrasos.
- Próximo atendimento.
- Situação de cada agendamento.

Quando o paciente entrar na sala, o profissional seleciona:

“Iniciar atendimento”.

O sistema deverá:

- Registrar o horário real de início.
- Atualizar o status para “Em atendimento”.
- Atualizar o dashboard.
- Atualizar a recepção.
- Registrar o evento de auditoria.

Quando finalizar:

- Registrar horário de término.
- Atualizar a fila.
- Registrar a conclusão administrativa.
- Processar pendências de retorno.
- Processar o registro financeiro básico correspondente, quando aplicável.

Não obrigar a criação de prontuários clínicos nessa versão.

Não armazenar anotações clínicas desnecessárias.

Estados do agendamento e estados financeiros deverão ser separados.

Uma consulta concluída não significa pagamento recebido.

Definir máquinas de estado explícitas para agendamento, atendimento, retorno e recebimento.

---

# 24. RETORNOS INTELIGENTES

Ao finalizar um atendimento, o profissional deverá poder informar se o paciente necessita de retorno.

Opções:

- Sem retorno.
- Retorno em determinado número de dias.
- Retorno em semanas.
- Retorno em meses.
- Data específica.

Exemplos:

- Retorno em 15 dias.
- Retorno em 30 dias.
- Retorno em três meses.
- Retorno em data determinada.

O profissional também deverá indicar a natureza administrativa do retorno:

- Gratuito.
- Cobrado.
- Vinculado a convênio.
- Pendente de verificação administrativa, quando necessário.

O sistema deverá criar uma solicitação de retorno para a recepção.

A recepção deverá visualizar:

- Paciente.
- Profissional.
- Data recomendada.
- Tipo de retorno.
- Duração sugerida.
- Modalidade de atendimento.
- Situação administrativa.

O Vista Saúde consultará a agenda e sugerirá horários próximos ao período recomendado.

A recepcionista conversará com o paciente e confirmará um horário.

Não agendar automaticamente sem confirmação apropriada.

## Retorno para apresentação de exames

Para consultas médicas, considerar as normas profissionais aplicáveis à continuidade de uma consulta para apreciação de exames solicitados.

Quando o profissional classificar o retorno como continuação da consulta para avaliação de exames, apresentar um alerta administrativo sobre a possibilidade de não caber nova cobrança.

Não aplicar indiscriminadamente regras médicas a todas as profissões.

Não assumir que todo retorno em qualquer prazo é gratuito.

Não tomar decisão clínica ou regulatória autonomamente.

Permitir revisão por responsável autorizado.

Documentar as regras implementadas e suas referências regulatórias antes da utilização comercial.

## Duração

Duração padrão sugerida para retorno de exames: 30 minutos.

Configurável pela clínica e profissional, respeitando aprovações.

## Notificações

Retornos deverão receber os mesmos lembretes e mecanismos de confirmação das consultas normais.

---

# 25. PACIENTES E IDENTIDADE ADMINISTRATIVA

Criar um módulo de gerenciamento administrativo de pacientes.

Dados mínimos, conforme necessidade:

- Nome.
- Telefone.
- E-mail, quando informado.
- Identificadores administrativos necessários.
- Preferências de contato.
- Status de verificação.
- Informações de convênio pertinentes.

Evitar coletar dados excessivos.

Cada estabelecimento deverá possuir seu próprio cadastro administrativo e histórico do paciente.

Exemplo:

Uma pessoa é atendida na Cali Saúde.

Posteriormente, é atendida na Miss Fortune Saúde.

A Miss Fortune Saúde não poderá visualizar:

- Consultas anteriores na Cali Saúde.
- Valores pagos na Cali Saúde.
- Convênios utilizados em outros atendimentos.
- Histórico de cancelamentos.
- Informações administrativas da outra organização.
- Documentos da outra organização.

A confirmação de um número de telefone poderá ser utilizada como parte de um processo de verificação, mas não deverá autorizar compartilhamento entre clínicas.

## Histórico administrativo

- Agendamentos.
- Atendimentos concluídos.
- Retornos.
- Cancelamentos.
- Faltas.
- Pagamentos.
- Pendências.
- Histórico de contato administrativo, quando autorizado.

Não implementar prontuário eletrônico completo na V1.

Não criar campos de diagnóstico apenas para aparentar completude.

---

# 26. IMPORTAÇÃO DE PACIENTES

Permitir importação por:

- CSV.
- Excel/XLSX.

Criar um fluxo guiado.

1. Selecionar arquivo.
2. Validar formato e tamanho.
3. Identificar colunas.
4. Permitir mapeamento manual.
5. Apresentar prévia.
6. Validar registros.
7. Identificar possíveis duplicidades dentro da organização.
8. Permitir revisão.
9. Confirmar importação.
10. Gerar relatório do resultado.

Exemplo de colunas:

- Nome.
- Telefone.
- E-mail.
- Data de nascimento, quando necessária e autorizada.
- Identificador interno.

Não fundir pacientes automaticamente apenas por nomes semelhantes ou telefones iguais.

Não importar registros para a organização errada.

Proteger contra arquivos maliciosos, fórmulas perigosas e exportações suscetíveis a CSV injection.

Importações grandes deverão possuir tratamento adequado de progresso e falhas.

Não manter arquivos originais desnecessariamente.

Oferecer modelo de planilha para facilitar futuras migrações.

---

# 27. CONVÊNIOS E PLANOS DE SAÚDE

O mercado brasileiro exige suporte administrativo a atendimentos particulares e por convênio.

Cada organização deverá cadastrar:

- Operadoras.
- Planos aceitos.
- Serviços e procedimentos elegíveis.
- Profissionais habilitados ou vinculados.
- Valores administrativos negociados.
- Regras de autorização.
- Prazos previstos de recebimento.
- Observações administrativas.
- Situação ativa ou inativa.

Permitir configurar convênios durante o onboarding e posteriormente.

O sistema deverá distinguir:

- Operadora.
- Produto ou plano da operadora.
- Cobertura informada.
- Procedimento.
- Profissional elegível.
- Valor previsto.
- Necessidade de autorização.

Durante o agendamento online, quando o paciente selecionar determinado plano, mostrar somente as opções compatíveis com as configurações cadastradas pela clínica.

Não garantir cobertura real sem validação apropriada.

Permitir confirmação manual de elegibilidade.

## Faturamento V1

O controle será inicialmente manual.

Estados financeiros administrativos poderão incluir:

- A faturar.
- Enviado à operadora.
- Aguardando recebimento.
- Recebido.
- Recebido parcialmente.
- Glosado.
- Cancelado.
- Em revisão.

Registrar valores, datas, referências e responsáveis.

Não implementar integração direta com operadoras, elegibilidade em tempo real ou transmissão TISS como se já estivessem disponíveis.

Preparar arquitetura futura para essas integrações.

Consultar documentação atualizada da ANS e validar regras reais com profissionais do setor antes de implementar faturamento integrado.

---

# 28. FINANCEIRO BÁSICO DO VISTA SAÚDE

O Vista Saúde deverá possuir controle financeiro administrativo suficiente para a operação diária.

Não substituir o futuro Vista Finance.

Permitir registrar:

- Valor previsto do atendimento.
- Valor cobrado.
- Desconto autorizado.
- Valor recebido.
- Valor pendente.
- Forma de pagamento.
- Data de recebimento.
- Pagamento parcial.
- Atendimento gratuito.
- Atendimento por convênio.
- Valor a faturar.
- Recebimento de convênio.
- Ajustes autorizados.
- Estornos e correções administrativas.

Formas de pagamento configuráveis:

- Pix.
- Dinheiro.
- Cartão de débito.
- Cartão de crédito.
- Transferência.
- Convênio.
- Outras modalidades pertinentes.

Não confundir forma de pagamento com modalidade de financiamento por convênio.

Permitir pagamento antes ou depois do atendimento conforme políticas da clínica, como padrão técnico proposto sujeito à validação operacional.

A finalização do atendimento deverá gerar ou atualizar a obrigação financeira correspondente quando aplicável.

Não registrar automaticamente dinheiro recebido apenas porque o profissional finalizou a consulta.

Pagamentos efetivos deverão ser confirmados por usuário autorizado ou futura integração financeira confiável.

Manter histórico de ajustes.

Utilizar representação monetária precisa, evitando números de ponto flutuante para operações financeiras.

Não permitir duplicação de cobranças por repetição de requisições.

Não implementar contabilidade completa, fluxo de caixa avançado, comissões sofisticadas ou integração bancária dentro da V1 do Vista Saúde.

Essas funcionalidades pertencerão prioritariamente ao Vista Finance.

Preparar eventos internos que permitam integração futura sem dependência obrigatória.

---

# 29. GESTÃO DE PROFISSIONAIS E FUNCIONÁRIOS

O proprietário deverá possuir uma central de equipe.

Visualizar:

- Profissionais cadastrados.
- Funcionários.
- Cargos.
- Convites pendentes.
- Disponibilidade.
- Agendamentos.
- Atendimentos concluídos.
- Cancelamentos.
- Atividade administrativa pertinente.
- Solicitações de alteração.
- Situação do vínculo.

Não criar sistemas de metas individuais obrigatórias.

Não gamificar produtividade médica.

Não ranquear profissionais por quantidade de atendimentos como medida de qualidade clínica.

Não transformar auditoria em monitoramento invasivo.

O proprietário poderá acompanhar a operação da própria clínica, mas não:

- Entrar na conta pessoal de outro usuário.
- Acessar informações de outras clínicas.
- Ver atividades realizadas fora de seu estabelecimento.
- Ler mensagens privadas arbitrariamente.
- Acessar credenciais de funcionários.

Permitir desligamento de colaboradores sem excluir os registros históricos cuja preservação seja necessária.

---

# 30. CHAT INTERNO

Implementar comunicação interna entre funcionários da mesma organização.

Funcionalidades iniciais:

- Conversas individuais.
- Grupos.
- Mensagens.
- Histórico.
- Indicador de mensagens não lidas.
- Notificações.
- Data e horário.
- Estado de envio.
- Busca de mensagens, respeitando permissões.

Toda conversa deverá possuir controle de participantes.

A participação em uma organização não autoriza automaticamente leitura de todas as conversas.

O proprietário não deverá possuir acesso irrestrito a mensagens privadas.

Não implementar comunicação entre clínicas por padrão.

Não incentivar o envio de prontuários ou informações clínicas sensíveis pelo chat na V1.

Definir política de retenção e tratamento de mensagens.

Preparar armazenamento seguro e histórico persistente.

Se anexos forem considerados, tratar como funcionalidade separada, com limites, validações, autorização e armazenamento privado.

Não implementar anexos inseguros para aparentar completude.

---

# 31. CENTRAL DE NOTIFICAÇÕES

O sistema deverá possuir uma arquitetura consistente de notificações.

Canais:

- Notificação interna persistente.
- Toast.
- Push.
- WhatsApp.
- E-mail, quando apropriado.

Eventos possíveis:

- Paciente chegou.
- Novo agendamento.
- Cancelamento.
- Retorno solicitado.
- Oferta de lista de espera.
- Solicitação de aprovação.
- Aprovação concluída.
- Mensagem recebida.
- Convite.
- Alerta financeiro.
- Relatório mensal disponível.
- Alterações administrativas relevantes.

Permitir:

- Marcar como lida.
- Marcar todas como lidas.
- Filtrar por estabelecimento.
- Filtrar por categoria.
- Configurar preferências.
- Navegar até o recurso autorizado correspondente.

Notificações deverão respeitar o contexto da organização.

O toast não deverá bloquear a utilização do sistema.

Evitar notificações repetidas desnecessariamente.

Push notifications dependem de suporte do navegador, permissões do dispositivo e infraestrutura adequada.

Não presumir que todo dispositivo oferece comportamento idêntico.

Evitar informações sensíveis na tela bloqueada do celular.

Implementar fallback para notificações internas quando push estiver indisponível.

---

# 32. RELATÓRIOS MENSAIS

No encerramento de cada mês, o Vista Saúde deverá gerar um relatório administrativo automático.

O sistema deverá compreender corretamente:

- Meses de 28 dias.
- Meses de 29 dias.
- Meses de 30 dias.
- Meses de 31 dias.
- Anos bissextos.
- Fuso horário do estabelecimento.
- Mudanças de ano.

Relatórios poderão apresentar:

- Total de agendamentos.
- Atendimentos realizados.
- Cancelamentos.
- Faltas.
- Novos pacientes.
- Retornos.
- Atendimentos particulares.
- Atendimentos por convênio.
- Ocupação administrativa.
- Distribuição por profissional.
- Valores cobrados.
- Valores efetivamente recebidos.
- Pendências.
- Valores de convênios a faturar.

Não confundir faturamento previsto com caixa recebido.

Não gerar metas individuais obrigatórias.

Permitir consultar relatórios anteriores.

Exportações:

- PDF.
- XLSX.
- CSV, quando pertinente.

Executar a geração de maneira idempotente.

Não produzir relatórios duplicados caso a tarefa seja executada novamente.

Permitir reconstrução ou correção versionada quando existirem ajustes posteriores autorizados.

Registrar geração e exportação dos relatórios quando necessário.

---

# 33. AUDITORIA E HISTÓRICO ADMINISTRATIVO

Implementar uma trilha de auditoria consistente desde a fundação.

Registrar eventos relevantes, como:

- Acesso ao ambiente de uma clínica.
- Encerramento explícito de sessão ou contexto, quando observável.
- Criação de registros.
- Alterações.
- Cancelamentos.
- Mudanças de permissões.
- Convites.
- Aprovações.
- Alterações financeiras.
- Importações.
- Exportações.
- Mudanças de configuração.
- Ações administrativas privilegiadas.

Informações:

- Autor da ação.
- Organização.
- Data e horário.
- Tipo de evento.
- Entidade afetada.
- Resultado.
- Identificador de correlação, quando necessário.
- Alterações pertinentes, com proteção de informações sensíveis.

Não registrar senhas, tokens, códigos de verificação ou conteúdo privado desnecessário.

Não afirmar que um usuário “saiu” em determinado horário se o navegador simplesmente perdeu conexão ou foi encerrado sem evento observável.

Distinguir logout explícito, expiração e última atividade conhecida.

Registros de auditoria não poderão ser editados ou apagados arbitrariamente por usuários comuns ou proprietários.

Definir retenção apropriada.

Não confundir logs de auditoria de negócio com logs técnicos de desenvolvimento.

---

# 34. CENTRAL DE CONFIGURAÇÕES

O proprietário deverá possuir uma área organizada de configurações.

Categorias:

## Estabelecimento

- Nome.
- Logo.
- Cores.
- Endereço.
- Contatos.
- Fuso horário.
- Categoria.

## Atendimento

- Especialidades.
- Serviços.
- Procedimentos.
- Durações.
- Retornos.
- Modalidades de atendimento.

## Agenda

- Horário de funcionamento.
- Intervalos.
- Bloqueios.
- Feriados manuais.
- Antecedência mínima.
- Aprovação.
- Cancelamentos.
- Reagendamentos.

## Lista de espera

- Ativação.
- Estratégia de prioridade.
- Prazo de resposta.
- Regras de elegibilidade.

## Convênios

- Operadoras.
- Planos.
- Profissionais.
- Procedimentos.
- Valores.
- Regras administrativas.

## Equipe

- Funcionários.
- Profissionais.
- Cargos.
- Permissões.
- Aprovações.

## Comunicação

- WhatsApp.
- Notificações.
- Templates.
- Preferências.

## Segurança

- Sessões.
- Configurações disponíveis.
- Auditoria.
- Exportações autorizadas.

## Assinatura

- Produto contratado.
- Recursos habilitados.
- Limites.
- Situação comercial.
- Contato com a Vistanology.

Não exibir configurações que ainda não possuam implementação real como se estivessem funcionais.

---

# 35. PAINEL ADMINISTRATIVO GLOBAL DA VISTANOLOGY

Criar um ambiente exclusivo para a administração da empresa Vistanology.

Separado da administração das clínicas.

O fundador deverá conseguir:

- Consultar organizações.
- Criar organizações.
- Ativar organizações.
- Gerenciar categorias comerciais.
- Configurar taxas de implantação.
- Configurar mensalidades.
- Conceder descontos.
- Habilitar produtos.
- Desabilitar produtos.
- Configurar limites.
- Habilitar funcionalidades adicionais.
- Gerenciar contratos administrativos.
- Registrar pagamentos de assinaturas.
- Consultar indicadores técnicos.
- Acompanhar falhas operacionais.
- Consultar eventos administrativos da plataforma.
- Gerenciar situações de suspensão.
- Gerenciar solicitações de suporte.

Implementar feature flags e entitlements de maneira consistente.

Não utilizar apenas condicionais visuais para esconder recursos.

Toda funcionalidade restrita deverá ser protegida também no servidor.

O administrador global não deverá possuir, por padrão, acesso irrestrito a pacientes, pagamentos clínicos, mensagens privadas ou documentos das clínicas.

Criar fronteiras claras para suporte excepcional, com autorização, escopo limitado e auditoria, quando realmente necessário e aprovado.

Não implementar impersonation.

A Vistanology administra a plataforma; não administra automaticamente a prática profissional de seus clientes.

---

# 36. DESIGN SYSTEM — IDENTIDADE VISTANOLOGY

A identidade visual é parte central do produto.

A Vistanology possui inspiração Frutiger Aero.

Entretanto, o resultado deverá ser original, profissional, moderno e apropriado para utilização diária em saúde.

Não copiar diretamente Windows Vista, Microsoft, Apple ou outras marcas.

Não utilizar logotipos, ícones proprietários, wallpapers protegidos ou elementos que sugiram afiliação indevida.

## Vistanology OS

Direção artística:

- Azul cristalino.
- Verde natural.
- Vidro.
- Água.
- Luz.
- Profundidade.
- Sensação de tecnologia humana.
- Futuro otimista.
- Elementos tridimensionais controlados.
- Natureza e tecnologia em harmonia.

Referência conceitual: a sensação emocional positiva do Frutiger Aero, reinterpretada para um produto contemporâneo.

Não produzir uma imitação literal de um sistema operacional antigo.

## Vista Saúde

Direção artística:

- Azul-celeste.
- Branco.
- Aqua.
- Tons suaves de verde.
- Superfícies limpas.
- Transparências discretas.
- Legibilidade excepcional.
- Sensação de confiança.
- Organização.
- Acolhimento.
- Profissionalismo.

## Vista Finance futuro

Direção visual reservada:

- Verde-esmeralda.
- Branco.
- Tons financeiros sofisticados.
- Clareza analítica.

Não implementar interfaces financeiras avançadas apenas para demonstrar essa identidade.

## Componentes

Criar componentes coerentes:

- Botões.
- Inputs.
- Checkboxes.
- Radio buttons.
- Selects.
- Calendários.
- Date pickers.
- Time pickers.
- Modais.
- Dialogs.
- Drawers.
- Tooltips.
- Toasts.
- Badges.
- Tabelas.
- Cards.
- Menus.
- Barras de navegação.
- Breadcrumbs.
- Skeletons.
- Estados vazios.
- Alertas.
- Gráficos úteis.
- Componentes de confirmação.
- Indicadores de progresso.

Criar design tokens para:

- Cores.
- Tipografia.
- Espaçamento.
- Raios.
- Sombras.
- Elevação.
- Bordas.
- Estados interativos.
- Transições.
- Breakpoints.

Não utilizar glassmorphism em excesso.

Não sacrificar contraste para preservar efeitos visuais.

Não transformar toda interface em cartões enormes e arredondados.

Não utilizar gradientes genéricos indiscriminadamente.

Não criar uma aparência de template SaaS produzido automaticamente.

As telas deverão possuir identidade, hierarquia, densidade adequada e propósito operacional.

---

# 37. EXPERIÊNCIA DESKTOP E MOBILE

Desktop e celular possuem igual prioridade.

Não desenvolver apenas para desktop e posteriormente reduzir a largura dos componentes.

## Desktop

Priorizar:

- Calendários amplos.
- Visão simultânea de profissionais.
- Tabelas.
- Operações rápidas.
- Atalhos.
- Filtros.
- Painéis administrativos.
- Navegação consistente.

## Mobile

Priorizar:

- Interações por toque.
- Navegação apropriada.
- Agenda compacta.
- Fila do profissional.
- Notificações.
- Registro rápido de atendimento.
- Formulários adaptados.
- Áreas de toque confortáveis.
- Ausência de rolagem horizontal indevida.
- Uso real com uma mão, quando aplicável.

Testar em larguras representativas:

- 320px.
- 360px.
- 390px.
- 430px.
- 768px.
- 1024px.
- 1280px.
- 1440px.
- 1920px.

Não esconder funcionalidades essenciais no mobile.

Adaptar interações e composição visual.

Observar acessibilidade, navegação por teclado, foco, contraste, leitores de tela e preferência por movimento reduzido.

Adotar WCAG 2.2 AA como referência de qualidade.

---

# 38. PROGRESSIVE WEB APP

O Vistanology OS deverá ser uma aplicação web instalável quando suportado pelo dispositivo.

Preparar:

- Web App Manifest.
- Ícones originais.
- Instalação.
- Service worker.
- Atualizações controladas.
- Notificações push.
- Identidade visual apropriada.
- Experiência standalone.

Não armazenar indiscriminadamente dados de pacientes no cache do service worker.

Não prometer funcionamento offline de operações críticas sem arquitetura específica para sincronização e conflitos.

Durante indisponibilidade de rede:

- Informar o usuário adequadamente.
- Evitar perda silenciosa de operações.
- Impedir confirmações enganosas.
- Permitir novas tentativas seguras.
- Não exibir dados privados de sessões encerradas.

Cache de recursos estáticos deverá ser separado de conteúdo autenticado.

---

# 39. INTERNACIONALIZAÇÃO E CONTEXTO BRASILEIRO

Idioma inicial: português brasileiro.

Utilizar:

- Formatos brasileiros de datas.
- Horários apropriados.
- Real brasileiro.
- Máscaras de telefone.
- Prefixo +55 quando pertinente.
- Terminologia natural.
- Formatação monetária correta.
- Fuso horário por estabelecimento.

Não utilizar traduções literais estranhas.

Não misturar inglês desnecessariamente nas interfaces destinadas a clínicas brasileiras.

Preparar estrutura de internacionalização futura sem implementar dezenas de idiomas.

Mensagens de erro deverão ser claras e úteis.

Exemplo:

Evitar: “Request failed with status 409”.

Preferir: “Este horário acabou de ser reservado. Escolha outro horário disponível.”

---

# 40. SEGURANÇA E PRIVACIDADE

Este projeto opera no contexto da saúde.

Mesmo sem prontuário eletrônico, informações de agendamentos, especialidades, convênios e atendimentos podem revelar informações sensíveis.

Não tratar o projeto como um CRUD comum.

Implementar segurança e privacidade desde o projeto arquitetural.

Considerar:

- LGPD.
- Tratamento de dados pessoais sensíveis.
- Minimização de dados.
- Finalidade.
- Controle de acesso.
- Retenção.
- Exportação.
- Exclusão quando juridicamente aplicável.
- Segurança de transporte.
- Segurança de armazenamento.
- Gerenciamento de sessões.
- Auditoria.
- Segregação de ambientes.
- Backups.
- Recuperação de desastre.
- Gerenciamento de segredos.
- Resposta a incidentes.
- Proteção de arquivos.
- Proteção de APIs.
- Rate limiting.
- Validação de entradas.
- Proteção contra XSS.
- Proteção contra CSRF quando aplicável.
- Proteção contra SQL injection.
- Proteção contra ataques de autorização.
- Proteção contra enumeração de usuários.
- Proteção contra abuso de fluxos de verificação.

Utilizar ferramentas, bibliotecas e padrões consolidados.

Definir responsabilidades de controlador e operador conforme o contexto jurídico futuro.

Não declarar que o sistema é certificado, plenamente adequado à LGPD ou aprovado por conselhos profissionais apenas porque possui mecanismos técnicos de segurança.

Antes de operar com dados reais, realizar revisão técnica, jurídica e operacional apropriada.

Durante todo o desenvolvimento inicial, utilizar exclusivamente dados sintéticos.

Nunca utilizar pacientes reais em seeds, screenshots, logs ou testes.

Não armazenar segredos no Git.

Criar `.env.example` sem credenciais reais.

---

# 41. BANCO DE DADOS E MODELAGEM DE DOMÍNIO

Planejar cuidadosamente entidades e relacionamentos.

Como ponto de partida, avaliar entidades equivalentes a:

- Users.
- UserIdentities.
- Sessions.
- Organizations.
- OrganizationMemberships.
- Roles.
- Permissions.
- MembershipRoles.
- Invitations.
- Products.
- ProductEntitlements.
- Subscriptions.
- CommercialContracts.
- OrganizationSettings.
- Specialties.
- ProfessionalProfiles.
- ProfessionalMembershipProfiles.
- Services.
- ProfessionalServices.
- WorkingHours.
- ScheduleExceptions.
- ScheduleChangeRequests.
- Patients.
- PatientContactVerifications.
- InsuranceProviders.
- InsurancePlans.
- OrganizationInsurancePlans.
- ServiceInsuranceEligibility.
- Appointments.
- AppointmentStatusHistory.
- AppointmentConfirmations.
- WaitlistEntries.
- WaitlistOffers.
- ReceptionCheckIns.
- AdministrativeEncounters.
- ReturnRequests.
- FinancialObligations.
- PaymentRecords.
- PaymentAdjustments.
- InsuranceClaimsAdministrativeRecords.
- Conversations.
- ConversationParticipants.
- Messages.
- Notifications.
- NotificationPreferences.
- DeviceSubscriptions.
- AuditEvents.
- ReportRuns.
- ImportJobs.
- IntegrationEvents.
- BackgroundJobs.

Essa lista representa domínios candidatos, não uma obrigação de criar tabelas sem necessidade.

O arquiteto deverá consolidar, separar ou renomear entidades justificadamente.

Garantias:

- Integridade referencial.
- Isolamento por tenant.
- Constraints.
- Índices.
- Unicidade apropriada.
- Transações.
- Concorrência.
- Histórico.
- Migrations.
- Estratégias de exclusão.
- Tratamento de valores monetários.
- Tratamento de datas.
- Validação de estados.

Não duplicar informações sem estratégia de consistência.

Não utilizar JSON como substituto indiscriminado de modelagem relacional.

Não confiar somente em validações do frontend.

Produzir um diagrama entidade-relacionamento documentado.

---

# 42. TAREFAS ASSÍNCRONAS E EVENTOS

Preparar processamento confiável para operações que não precisam bloquear requisições.

Exemplos:

- Envio de lembretes.
- Expiração de reservas.
- Expiração de ofertas.
- Processamento da lista de espera.
- Geração de relatórios.
- Importações.
- Envio de notificações.
- Retentativas de integrações.
- Processamento de webhooks.

Avaliar uma fila persistente adequada à arquitetura inicial.

Evitar depender exclusivamente de timers em memória.

As tarefas deverão sobreviver a reinicializações quando necessário.

Implementar:

- Idempotência.
- Retentativas controladas.
- Backoff.
- Registro de erros.
- Estado de execução.
- Tratamento de falhas permanentes.
- Observabilidade.
- Correlação de eventos.

Avaliar padrão transactional outbox para eventos críticos.

Não enviar confirmação definitiva antes da persistência bem-sucedida da operação correspondente.

---

# 43. EXPERIÊNCIA DE DEMONSTRAÇÃO COMERCIAL

Criar uma organização fictícia para demonstrações internas.

Sugestão:

Cali Saúde — Clínica Multidisciplinar Demonstrativa.

Criar dados sintéticos consistentes:

- Proprietário que também atende.
- Médicos.
- Dentista.
- Fisioterapeuta.
- Recepcionistas.
- Gerente.
- Pacientes fictícios.
- Convênios fictícios ou claramente ilustrativos.
- Agendamentos.
- Retornos.
- Cancelamentos.
- Pendências.
- Mensagens.
- Relatórios.
- Lista de espera.

Criar uma segunda organização fictícia:

Miss Fortune Saúde.

Permitir demonstrar um profissional que trabalha nas duas organizações com a mesma conta.

A demonstração deverá permitir validar visualmente o isolamento de dados.

Não utilizar nomes, documentos ou números de telefone reais de pacientes.

Impedir envio de mensagens externas para destinatários reais durante testes.

Não criar credenciais demonstrativas inseguras utilizáveis em produção.

Criar dados reproduzíveis por seeds.

Documentar como restaurar o cenário de demonstração sem prejudicar outros ambientes.

---

# 44. MAPA DE TELAS

Planejar e implementar as telas necessárias conforme prioridade.

## Vistanology OS

- Login.
- Registro.
- Verificação.
- Recuperação de acesso.
- Central pessoal.
- Seletor de estabelecimentos.
- Central de aplicativos.
- Perfil.
- Preferências.
- Sessões.
- Notificações.
- Convites.

## Vista Saúde

- Onboarding.
- Dashboard.
- Agenda diária.
- Agenda semanal.
- Agenda mensal.
- Novo agendamento.
- Detalhes do agendamento.
- Lista de espera.
- Ofertas da lista de espera.
- Recepção.
- Fila do profissional.
- Atendimento em andamento.
- Finalização de atendimento.
- Retornos.
- Pacientes.
- Cadastro de paciente.
- Histórico administrativo.
- Importação.
- Profissionais.
- Equipe.
- Cargos.
- Permissões.
- Convites.
- Especialidades.
- Procedimentos.
- Convênios.
- Recebimentos.
- Pendências.
- Faturamento administrativo de convênios.
- Relatórios.
- Chat.
- Notificações.
- Aprovações.
- Auditoria.
- Configurações.

## Administração global

- Dashboard da Vistanology.
- Organizações.
- Detalhes da organização.
- Contratos.
- Assinaturas.
- Produtos.
- Recursos habilitados.
- Limites.
- Eventos técnicos.
- Auditoria global.

## Experiência pública limitada

- Página de agendamento da clínica.
- Escolha de modalidade.
- Seleção de serviço.
- Seleção de horário.
- Identificação.
- Confirmação.
- Gerenciamento seguro de reserva.
- Confirmação de oferta da lista de espera.

Todas as telas deverão estar vinculadas a fluxos reais.

Não criar páginas vazias apenas para aumentar a quantidade de rotas.

---

# 45. FUNCIONALIDADES EXPLICITAMENTE FUTURAS

Não implementar completamente nesta V1:

## Vista Saúde Paciente

Portal gratuito com:

- Conta pessoal.
- Login Google.
- Autenticação por WhatsApp.
- Histórico autorizado de agendamentos em diferentes clínicas.
- Documentos disponibilizados por profissionais.
- Download seguro de atestados.
- Download de pedidos de exames.
- Área pessoal de saúde.

## Gestão familiar

- Dependentes.
- Filhos menores.
- Representação legal.
- Autorização de familiares adultos.
- Permissões específicas.
- Revogação de acesso.

## Marketplace de saúde

Busca pública de profissionais por:

- Cidade.
- Especialidade.
- Convênio.
- Particular.
- Ambos.
- Disponibilidade.

O profissional poderá escolher futuramente:

- Aparecer publicamente.
- Utilizar somente o link próprio de agendamento.
- Desativar agendamentos online.

A publicação de profissionais deverá considerar verificação de registros e normas aplicáveis.

## Avaliações verificadas

Somente pacientes que efetivamente realizaram atendimentos.

Com moderação, privacidade, possibilidade de contestação e respeito às normas profissionais.

## Recepcionista virtual por IA

Adicional opcional.

Horários configuráveis:

- 24 horas por dia.
- Somente fora do expediente.
- Horários específicos.
- Desativada.

Transferência para atendimento humano.

Foco administrativo.

Não fornecer diagnóstico ou aconselhamento clínico.

## Teleconsultas

Inicialmente, preparar a possibilidade arquitetural de modalidade remota.

Não implementar infraestrutura própria de vídeo.

## Prontuários eletrônicos

Não implementar nesta versão.

## Vista Finance completo

Não implementar nesta versão.

## Integração TISS e operadoras

Não implementar transmissão real nesta versão.

## Estoque e gestão avançada de salas e equipamentos

Requisitos ainda não completamente definidos pelo fundador.

Não expandir automaticamente a V1 para esses domínios sem justificativa e aprovação.

Documentar as expansões futuras sem criar interfaces falsas.

---

# 46. DOCUMENTAÇÃO PERMANENTE OBRIGATÓRIA

Este projeto deverá preservar seu contexto independentemente do agente de IA utilizado.

Criar documentação permanente dentro do repositório.

Estrutura sugerida:

- `README.md`
- `AGENTS.md`
- `CHANGELOG.md`
- `SECURITY.md`
- `CONTRIBUTING.md`
- `.env.example`
- `docs/PRODUCT_VISION.md`
- `docs/FOUNDER_DECISIONS.md`
- `docs/PRODUCT_REQUIREMENTS.md`
- `docs/V1_SCOPE.md`
- `docs/FUTURE_ROADMAP.md`
- `docs/ARCHITECTURE.md`
- `docs/DATABASE.md`
- `docs/DATA_MODEL.md`
- `docs/MULTI_TENANCY.md`
- `docs/AUTHORIZATION.md`
- `docs/BUSINESS_RULES.md`
- `docs/SCHEDULING.md`
- `docs/WAITLIST.md`
- `docs/RECEPTION.md`
- `docs/RETURN_WORKFLOW.md`
- `docs/INSURANCE.md`
- `docs/FINANCIAL_RULES.md`
- `docs/NOTIFICATIONS.md`
- `docs/DESIGN_SYSTEM.md`
- `docs/PRIVACY_AND_SECURITY.md`
- `docs/TESTING.md`
- `docs/LOCAL_DEVELOPMENT.md`
- `docs/INTEGRATIONS.md`
- `docs/KNOWN_ISSUES.md`
- `docs/IMPLEMENTATION_STATUS.md`
- `docs/NEXT_STEPS.md`
- `docs/AI_HANDOFF.md`
- `docs/adr/`
- `docs/development-log/`
- `reports/`

Adaptar a estrutura se necessário, preservando o conteúdo.

O arquivo `AGENTS.md` deverá informar aos futuros agentes:

- Visão do projeto.
- Regras fundamentais.
- Arquitetura.
- Convenções.
- Procedimento antes de alterar código.
- Procedimento de testes.
- Restrições de segurança.
- Documentação obrigatória.
- Localização do estado atual.
- Como continuar sem destruir funcionalidades existentes.

O arquivo `FOUNDER_DECISIONS.md` deverá distinguir:

- Decisões confirmadas pelo fundador.
- Recomendações técnicas adotadas.
- Padrões configuráveis.
- Hipóteses pendentes de validação.
- Funcionalidades futuras.

Não atribuir ao fundador decisões que ele não tomou.

---

# 47. LOGS DE DESENVOLVIMENTO E CONTINUIDADE

Ao concluir cada fase, registrar:

- Data.
- Objetivo.
- Funcionalidades implementadas.
- Arquivos relevantes.
- Alterações arquiteturais.
- Migrations.
- Testes executados.
- Resultado real dos testes.
- Problemas encontrados.
- Soluções adotadas.
- Dependências externas.
- Pendências.
- Próximos passos.

Criar checkpoints persistentes.

O arquivo `IMPLEMENTATION_STATUS.md` deverá informar objetivamente a situação de cada módulo:

- Não iniciado.
- Planejado.
- Em implementação.
- Implementado.
- Testado.
- Parcialmente funcional.
- Bloqueado.
- Dependente de integração externa.

Não marcar um módulo como concluído apenas porque a interface existe.

O arquivo `AI_HANDOFF.md` deverá permitir que um novo agente continue o projeto sem depender desta conversa.

Registrar decisões arquiteturais relevantes por ADRs.

Não armazenar cadeias de raciocínio privadas, credenciais ou dados sensíveis nos logs.

Registrar decisões, justificativas técnicas, evidências e resultados.

Manter o Git organizado, com commits coerentes após etapas verificadas.

Não executar comandos destrutivos no histórico sem autorização.

Não realizar push público sem autorização.

---

# 48. QUALIDADE E TESTES

Implementar testes reais.

## Testes unitários

- Regras de agendamento.
- Cálculo de prazos.
- Horários úteis.
- Feriados manuais.
- Cancelamentos.
- Retornos.
- Convênios.
- Estados financeiros.
- Permissões.
- Expiração de ofertas.
- Datas mensais.
- Anos bissextos.

## Testes de integração

- Banco de dados.
- Autenticação.
- Isolamento entre tenants.
- Convites.
- Troca de contexto.
- Agendamento concorrente.
- Operações transacionais.
- Lista de espera.
- Geração de registros financeiros.
- Auditoria.
- Filas persistentes.
- Notificações.

## Testes end-to-end

Implementar cenários representativos.

### Cenário 1 — Autônomo

Criar organização, proprietário profissional, serviço, paciente e agendamento.

### Cenário 2 — Clínica pequena

Criar proprietário, dois recepcionistas, profissionais e permissões independentes.

### Cenário 3 — Múltiplas clínicas

Um médico acessa Cali Saúde e Miss Fortune Saúde com a mesma conta.

Garantir isolamento integral dos dados.

### Cenário 4 — Recepção completa

Agendar, registrar chegada, inserir na fila, notificar, iniciar e concluir atendimento.

### Cenário 5 — Retorno

Finalizar consulta, indicar retorno em três meses, gerar solicitação e confirmar horário pela recepção.

### Cenário 6 — Convênio

Selecionar plano, filtrar profissional elegível, realizar atendimento, registrar valor a faturar e confirmar recebimento posteriormente.

### Cenário 7 — Lista de espera

Agendar horário alternativo, selecionar horário desejado, liberar vaga, oferecer antecipação, aceitar, trocar e redistribuir horário anterior.

### Cenário 8 — Concorrência

Dois pacientes aceitam simultaneamente a mesma oferta.

Somente uma confirmação deverá ser bem-sucedida.

### Cenário 9 — Aprovação

Profissional solicita mudança de horário. Proprietário aprova ou rejeita.

### Cenário 10 — Segurança

Usuário tenta acessar diretamente pacientes e agendamentos de outra organização.

Todas as operações deverão ser negadas.

### Cenário 11 — Importação

Importar planilha com dados válidos, inválidos e duplicados.

Revisar resultado e garantir pertencimento ao tenant correto.

### Cenário 12 — Relatórios

Gerar fechamentos mensais em fevereiro, meses de 30 dias, meses de 31 dias e ano bissexto.

### Cenário 13 — Financeiro

Concluir um atendimento sem pagamento.

Registrar pagamento parcial.

Registrar pagamento restante.

Garantir que não existam cobranças ou recebimentos duplicados.

### Cenário 14 — WhatsApp simulado

Gerar lembrete, registrar entrega simulada e processar confirmação idempotente.

### Cenário 15 — Isolamento de comunicação

Garantir que chat, push, toasts e notificações de uma organização não sejam enviados indevidamente a usuários de outra.

### Cenário 16 — Mobile

Executar fluxos essenciais em viewport de celular.

Não considerar aprovado apenas porque a página abre.

Também executar:

- Lint.
- Typecheck.
- Build.
- Testes automatizados.
- Verificação de migrations.
- Análise de dependências.
- Revisão de segurança.
- Revisão de acessibilidade.
- Revisão visual.

Não ocultar testes falhos.

Não desabilitar testes para obter aprovação artificial.

Não utilizar `any`, ignores de TypeScript ou supressões indiscriminadas para esconder problemas.

---

# 49. REVISÃO VISUAL OBRIGATÓRIA

Sempre que ferramentas de navegador estiverem disponíveis, utilizar navegador real para verificar as interfaces.

Gerar screenshots de desktop e mobile das telas implementadas.

Armazenar evidências em diretórios apropriados dentro de `reports/`.

Verificar:

- Alinhamentos.
- Hierarquia.
- Espaçamento.
- Overflow.
- Contraste.
- Legibilidade.
- Densidade de informação.
- Responsividade.
- Estados vazios.
- Estados de carregamento.
- Mensagens de erro.
- Navegação.
- Consistência.
- Usabilidade real.

Não considerar a primeira versão visual automaticamente satisfatória.

Realizar ciclos de melhoria.

Comparar as telas entre si e preservar coerência.

O sistema deverá parecer um produto desenvolvido por uma equipe profissional, não uma coleção desconexa de componentes produzidos por IA.

---

# 50. ROADMAP DE IMPLEMENTAÇÃO

Organize a implementação por dependências.

A seguinte sequência é proposta e poderá ser refinada justificadamente.

## Fase 00 — Planejamento

- Auditoria do ambiente.
- Arquitetura.
- Modelagem.
- Definição de segurança.
- Plano de testes.
- Documentação inicial.
- Mapa de telas.
- Critérios de aceite.

## Fase 01 — Foundation

- Configuração do projeto.
- Banco de dados.
- Migrations.
- Autenticação.
- Identidades.
- Organizações.
- Memberships.
- Permissões.
- Entitlements.
- Seeds.
- Ambiente local.
- Testes de isolamento.

## Fase 02 — Vistanology OS

- Central pessoal.
- Seletor de organizações.
- Central de aplicativos.
- Perfil.
- Convites.
- Sessões.
- Shell responsivo.
- Design system.

## Fase 03 — Vista Saúde Core

- Onboarding.
- Dashboard.
- Especialidades.
- Profissionais.
- Funcionários.
- Serviços.
- Configurações.
- Aprovações.

## Fase 04 — Agenda e pacientes

- Cadastro de pacientes.
- Histórico administrativo.
- Importação.
- Calendário.
- Disponibilidade.
- Agendamentos.
- Cancelamentos.
- Reagendamentos.
- Convênios.

## Fase 05 — Experiência pública

- Agendamento por link.
- Reservas.
- Aprovação manual e automática.
- Confirmação.
- Gerenciamento seguro de reserva.
- Regras de antecedência.
- Adaptador de WhatsApp.

## Fase 06 — Lista de espera

- Entradas.
- Ofertas.
- Expiração.
- Prioridades.
- Confirmações.
- Trocas transacionais.
- Redistribuição em cadeia.

## Fase 07 — Recepção

- Check-in.
- Filas.
- Push.
- Toasts.
- Atendimento em andamento.
- Finalização.
- Retornos.

## Fase 08 — Financeiro administrativo

- Obrigações financeiras.
- Recebimentos.
- Pagamentos parciais.
- Pendências.
- Convênios.
- Ajustes.
- Estornos.
- Alertas de cobrança de retornos.

## Fase 09 — Comunicação e gestão

- Chat.
- Notificações.
- Auditoria.
- Relatórios mensais.
- Exportações.

A auditoria fundamental e infraestrutura de notificações deverão começar antes desta fase, conforme suas dependências.

## Fase 10 — Administração Vistanology

- Organizações.
- Produtos.
- Entitlements.
- Contratos.
- Mensalidades.
- Implantação.
- Limites.
- Recursos.
- Administração operacional.

A fundação de contratos e entitlements deverá começar nas fases anteriores.

## Fase 11 — PWA e refinamento

- Instalação.
- Service worker.
- Mobile.
- Performance.
- Acessibilidade.
- Estados de erro.
- Refinamento visual.
- Demonstração comercial.

## Fase 12 — Validação integrada

- Testes completos.
- Revisão arquitetural.
- Revisão de segurança.
- Testes de concorrência.
- Revisão de privacidade.
- Documentação.
- Checkpoint final.
- Relatório de prontidão.
- Pendências reais para lançamento comercial.

Não passar para uma fase dependente enquanto sua fundação possuir erros críticos não resolvidos.

---

# 51. DEFINIÇÃO DE PRONTO

Uma funcionalidade somente poderá ser considerada pronta quando:

- A regra de negócio estiver implementada.
- Os dados forem persistidos corretamente.
- O backend validar as operações.
- O isolamento por tenant estiver garantido.
- As permissões forem verificadas.
- Os estados inválidos forem tratados.
- A interface for funcional.
- Desktop e mobile forem adequados.
- Estados de carregamento forem tratados.
- Estados vazios forem tratados.
- Estados de erro forem tratados.
- Os testes relevantes estiverem executados.
- A documentação estiver atualizada.
- As integrações reais e simuladas estiverem identificadas.
- As limitações conhecidas estiverem registradas.

Diferenciar claramente:

- Pronto para demonstração local.
- Pronto para integração externa.
- Pronto para ambiente de homologação.
- Pronto para produção.

Não confundir essas classificações.

O lançamento comercial com dados reais exigirá validações adicionais de infraestrutura, segurança, privacidade, backups, recuperação e integrações.

---

# 52. PROIBIÇÕES ABSOLUTAS

Não:

- Criar um dashboard falso.
- Simular CRUD funcional sem persistência.
- Criar botões que não fazem nada.
- Exibir notificações de sucesso sem operação concluída.
- Inventar resultados de testes.
- Inventar integrações externas.
- Inventar dados comerciais.
- Armazenar senhas em texto puro.
- Expor segredos.
- Ignorar isolamento multi-tenant.
- Utilizar autenticação puramente visual.
- Implementar autorização apenas no frontend.
- Copiar identidade visual de terceiros.
- Misturar os projetos de landing pages dos clientes ao sistema.
- Implementar produtos futuros indiscriminadamente.
- Realizar deploy sem autorização.
- Utilizar dados reais de pacientes.
- Contratar serviços externos sem autorização.
- Excluir arquivos preexistentes sem necessidade.
- Alterar requisitos silenciosamente.
- Criar dependências desnecessárias.
- Sacrificar segurança para obter uma demonstração impressionante.
- Alegar conformidade regulatória sem avaliação apropriada.
- Implementar uma funcionalidade apenas para marcar uma caixa de checklist.
- Finalizar a sessão sem atualizar o registro do estado real do projeto.

---

# 53. COMPORTAMENTO AUTÔNOMO DO AGENTE

Após o planejamento ser aprovado, trabalhe com autonomia técnica.

Não interrompa o desenvolvimento a cada pequena decisão.

Utilize as ferramentas disponíveis para:

- Inspecionar arquivos.
- Executar comandos.
- Escrever código.
- Rodar migrations.
- Rodar testes.
- Analisar erros.
- Abrir o navegador.
- Verificar interfaces.
- Produzir screenshots.
- Atualizar documentação.
- Criar checkpoints.

Se encontrar um erro, investigue a causa raiz.

Não aplique remendos frágeis apenas para esconder sintomas.

Se houver uma decisão técnica reversível, tome a decisão mais apropriada e documente.

Se houver um bloqueio externo, prepare o adaptador e prossiga com o desenvolvimento possível, deixando a limitação explícita.

Se o limite de contexto ou de execução impedir continuar, não abandone o projeto de maneira desorganizada.

Atualize imediatamente:

- Estado atual.
- Última etapa concluída.
- Próxima tarefa.
- Testes pendentes.
- Arquivos relevantes.
- Decisões importantes.
- Comandos necessários para continuar.

O próximo agente deverá conseguir retomar o trabalho com segurança.

---

# 54. PRIMEIRA ENTREGA ESPERADA

Antes de implementar, apresentar:

1. Sua compreensão da visão da Vistanology.
2. Escopo exato da V1.
3. Funcionalidades futuras excluídas.
4. Arquitetura proposta.
5. Stack recomendada e justificativa.
6. Organização do repositório.
7. Modelo inicial de banco de dados.
8. Estratégia multi-tenant.
9. Modelo de autenticação.
10. Modelo de permissões.
11. Estratégia de produtos e assinaturas.
12. Regras fundamentais de agendamento.
13. Estratégia transacional da lista de espera.
14. Estratégia de recepção e atendimento.
15. Estratégia administrativa de convênios.
16. Estratégia de notificações.
17. Estratégia de segurança.
18. Design system proposto.
19. Mapa de telas.
20. Roadmap por fases.
21. Plano de testes.
22. Riscos identificados.
23. Decisões técnicas propostas ainda não confirmadas.
24. Dependências externas.
25. Critérios de conclusão.

Não entregar uma resposta superficial.

Apresente um plano suficientemente detalhado para orientar a implementação completa.

Não repita simplesmente este documento.

Transforme-o em decisões arquiteturais, fluxos de negócio, dependências, etapas verificáveis e critérios de aceite.

---

# 55. DIRETRIZ FINAL DO FUNDADOR

A Vistanology não pretende construir apenas mais um software de gestão.

Pretende desenvolver um ecossistema brasileiro de produtos digitais reconhecíveis, confiáveis, úteis e visualmente memoráveis.

O Vista Saúde será o primeiro passo.

Hoje, queremos permitir que um profissional autônomo ou uma pequena clínica organize sua operação de maneira simples, segura e inteligente.

Amanhã, essa mesma fundação deverá permitir conectar profissionais, clínicas, pacientes, famílias e novos produtos da Vistanology.

Não tente construir toda essa visão de uma vez.

Construa a fundação correta.

Faça cada funcionalidade funcionar de verdade.

Preserve todas as decisões.

Documente tudo que importa.

Teste os fluxos críticos.

Crie uma experiência que seja agradável para o profissional que utiliza o sistema todos os dias.

Respeite os dados das pessoas.

Desenvolva como se este código fosse mantido, expandido e comercializado pelos próximos dez anos.

**VISTANOLOGY OS**

**VISTA SAÚDE V1**

Tecnologia humana. Gestão inteligente. Um futuro conectado.

---

Inicie agora a análise do ambiente e o planejamento arquitetural completo.

Se estiver em Plan Mode, permaneça em planejamento até a aprovação.

Após autorização, inicie a implementação progressiva, mantendo os checkpoints, logs, documentação e critérios de qualidade definidos neste documento.

# **Depois que o Codex apresentar o planejamento**

Não mande simplesmente um "pode fazer". Utilize este segundo prompt para autorizar a implementação.

Planejamento aprovado, desde que sejam preservados integralmente os requisitos, as fronteiras de segurança e o escopo do Master Prompt.

Inicie a implementação do Vistanology OS e Vista Saúde V1.

Trabalhe com autonomia técnica, seguindo a ordem de dependências estabelecida.

Não pare após criar somente o scaffold, a autenticação ou a interface inicial.

Prossiga pelas fases enquanto houver condições técnicas e capacidade de execução, mantendo testes, documentação, logs de desenvolvimento, screenshots e checkpoints.

Antes de considerar uma fase concluída, verifique seu funcionamento real.

Caso precise interromper por limite de contexto, execução ou dependência externa, atualize o AI_HANDOFF.md, IMPLEMENTATION_STATUS.md e NEXT_STEPS.md para permitir continuidade imediata em outra sessão.

Não realize deploy público, não contrate serviços e não utilize dados reais de pacientes.

Não reduza silenciosamente funcionalidades.

Não improvise segurança.

Priorize a fundação multi-tenant, a integridade dos dados, as regras de negócio e uma experiência visual excepcional.

Execute o projeto. Não apenas descreva como faria.

## **A dimensão do que estamos construindo**

# **55**

Diretrizes de produto e engenharia

# **13**

Fases de desenvolvimento

# **16**

Cenários essenciais de testes integrados

# **1**

Fundação tecnológica compartilhada

Uma observação importante: tomei algumas decisões técnicas complementares que não discutimos explicitamente, principalmente sobre concorrência no banco de dados, processamento assíncrono, autenticação, segurança e organização do repositório. Identifiquei essas decisões como propostas técnicas, sem confundi-las com as suas decisões comerciais.

Também deixei hospedagem, custos e contratação de infraestrutura para depois, exatamente como você pediu.

**Guarde esse Master Prompt. Ele é praticamente o documento fundador do Vistanology OS.** Agora você não está simplesmente pedindo para uma IA criar um site. Está dando a ela a especificação inicial de uma empresa de software.