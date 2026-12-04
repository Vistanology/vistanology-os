# Segurança

O ingresso Meta exige bytes íntegros, método e rota exatos, tamanho limitado, segredo de desafio separado, perfil de serviço protegido e vínculo do número na organização. Os gates de rede são explícitos. Leia [gateway](WEBHOOK_GATEWAY.md) e [rotação](SECRET_ROTATION.md).

As regras do PostgreSQL preservam as fronteiras entre organizações. As permissões são verificadas no servidor. A comparação de regressão abrange idempotência e eventos duplicados, concorrência de agenda, pagamento tardio e solicitações fora do vínculo.

A leitura e a alteração atômica de perfis foram verificadas com DPAPI sintético. A inspeção local do código e dos bundles por padrões de credenciais não encontrou correspondências após excluir a codificação de imagens embutidas em galerias antigas. Dois padrões coincidentes nessas imagens desapareceram quando o conteúdo de imagem foi isolado. Evidências anteriores foram preservadas.

Os textos de privacidade e exclusão são minutas. Confirme a identidade de quem controla os dados, canais de atendimento, regras de retenção, registros de consentimento e procedimentos de exclusão antes de publicar. [LGPD, arts. 16 e 18](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm)
