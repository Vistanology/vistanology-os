# Privacidade e retenção

Vista Saúde guarda identidade de equipe, dados administrativos de pacientes, agendamentos, vínculos, registros de atendimento administrativo, mensagens internas e valores. Organizações têm isolamento próprio. A conta de plataforma administra a operação comercial, e a recuperação clínica tem permissão independente de proprietário.

O PostgreSQL aplica RLS com contexto transacional. O worker usa APIs restritas. SSE revalida sessão, organização e destinatário. Chat exige participação na conversa. O navegador armazena apenas recursos públicos da PWA. Avisos do dispositivo exibem texto genérico. Consultas autenticadas e exportações usam `Cache-Control: no-store`.

Mensagens internas e avisos são removidos após 365 dias pelo worker. O preparo de importação expira por trabalho. O Web Push usa inscrições associadas à sessão e descarta trabalhos atrasados. Os prazos definitivos de dados operacionais, auditoria, backup e logs integram a homologação do ambiente e os processos da organização. A [LGPD](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) é a referência para essa definição.

## Retorno para avaliação de exames

O profissional de medicina pode sinalizar a finalidade administrativa do retorno. O sistema exibe o alerta para revisão, mantém a natureza indicada pelo responsável e exige confirmação da recepção para agendar. Os fluxos de outras profissões seguem a classificação administrativa indicada e a configuração da clínica. A [Resolução CFM nº 1.958/2010](https://sistemas.cfm.org.br/normas/arquivos/resolucoes/BR/2010/1958_2010.pdf) é a referência da sinalização para continuidade da consulta médica.

## Pendências de homologação

A implantação precisa validar as bases de tratamento, o atendimento aos direitos dos titulares, os prazos de guarda, a gestão de segredos e backups, a infraestrutura TLS e o plano de incidentes. E-mail e WhatsApp permanecem canais simulados no ambiente local. A entrega Web Push depende de VAPID e de verificação em dispositivos representativos.
