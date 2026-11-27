# Segurança

Dados de desenvolvimento e demonstração são sintéticos. O PostgreSQL local aceita conexões por loopback. Credenciais, mensagens de desenvolvimento, dados e backups ficam fora da pasta sincronizada.

API e worker usam papéis de execução separados e sem propriedade das tabelas. Migrations usam uma credencial própria. SQL delimitado por transação, RLS, permissões, vínculo ativo e entitlements controlam entrada e saída de dados. A administração Vistanology e os lançamentos de assinatura têm fronteiras separadas da operação clínica.

Ao relatar uma falha, inclua a versão, o cenário e o resultado observado. Omita dados pessoais, segredos e credenciais. Consulte [Privacidade e retenção](docs/PRIVACIDADE_E_RETENCAO.md) e a [evidência de verificação integrada](reports/phase-12/verification.md).

## Alterações V1.1 verificadas localmente

A leitura de faixas da agenda exige tenant ativo, produto e permissão de agendamento; contexto cruzado e conta sem direito são negados. A identidade pública só é retornada para clínica publicada. A busca comercial continua condicionada ao operador global e não cria vínculo clínico. Organizações com vínculo inativo são omitidas da central. As novas funções possuem search_path fixo e PUBLIC sem EXECUTE. Consulte as migrations 0045–0047 e os testes de integração.

A regressão local e npm audit não substituem auditoria independente, homologação ou procedimentos de produção.