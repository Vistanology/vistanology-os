# Segurança e isolamento do Vista Pay

| Ameaça | Controle verificado localmente | Dependência de homologação |
|---|---|---|
| Confirmação via API pública/admin ou worker comum | Papéis comuns sem EXECUTE na aplicação financeira. O worker Vista Pay tem apenas envelopes com lease e sem acesso direto de escrita à agenda. | Execução com credenciais e processos separados no host de homologação. |
| Webhook forjado, repetido ou com tenant no payload | Segredo próprio vinculado à conexão, tamanho limitado, payload tolerante a campos adicionais e persistência da projeção mínima antes de HTTP 200. O payload só dispara consulta. | Endpoint HTTPS confiável, segredo exclusivo, política de acesso e testes de reentrega reais. |
| Mistura de contas ou ambientes | FK composta por organização, carteira exclusiva no ambiente, validação independente do WalletId e host Sandbox fixo. Sem rota de produção. | Provar a conta recebedora autorizada e configuração de webhook no Sandbox. |
| Alteração de valor no cliente | API valida capacidade e sessão, deriva preços do snapshot e valida centavos antes da aplicação. | Revisão de políticas da Aline, gestão de sessão e proteção adequada do futuro frontend público. |
| Duplicata financeira | Uma intenção por retenção, referência externa estável, lease e estado persistido antes de POST, movimentos únicos e nenhuma repetição cega. | Exercitar perda da conexão com o gateway real e verificar comportamento de busca e reentrega. |
| Estorno sem autorização ou acima do valor | Direito `finance.adjust`, motivo, limite por saldo verificado e lookup por marcador. | Confirmar política de estorno e aprovação da proprietária. |
| Sessão revogada ou inválida | Reutiliza a sessão emitida no Scheduling Core com hash, validade e vínculo ao canal. | HTTPS, armazenamento de capacidades e controle operacional adequados. |
| Exposição de dados | Segredos externos em arquivo privado por referência. API registra somente status de erros e correlação. Ledger, Inbox e fila só são acessíveis por projeções. | Backups criptografados, revisão de retenção e permissões de exportação antes da implantação. |

O corte de confiança permanece no processo financeiro. Uma credencial financeira comprometida conseguiria exercer os comandos de job que lhe foram concedidos. Limitar acesso ao arquivo de configuração e ao processo, separar o payload do webhook da prova consultada e auditar tentativas de alteração. Nenhuma política de pagamentos reais é ativada por esta etapa.
