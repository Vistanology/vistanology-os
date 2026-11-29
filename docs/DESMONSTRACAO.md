# Demonstração Aurora em andamento

Veja V1.2_ACCEPTANCE.md e reports/v1.2-aurora/verification.md. Para cenário comparável: iniciar API/Vite com vista_dev e executar npx tsx scripts/aurora-verify-browser.ts. O cenário usa as datas originais 27 e 30/11/2026 e o Edge real, com dados sintéticos persistidos. V1.2 ainda não é release final.

---

# Demonstração local

Em um clone no Windows, execute `npm ci`, `npm run db:local`, `npm run db:migrate` e `npm run db:demo`. O último comando adiciona somente os registros identificados do cenário em `vista_dev`. Repetir o comando preserva os dados que já existem e adiciona o cenário referente à data atual quando pertinente.

Execute a API e o worker em terminais separados. Para demonstrar a instalação da PWA, gere `npm run build` e use `npm run preview --workspace @vistanology/web`. Abra [Vista Saúde no ambiente local](http://127.0.0.1:5173).

| Conta sintética | Jornada |
|---|---|
| `alex@vista-demo.test` | Acesse Cali Saúde como proprietário e profissional. Confira agenda, recepção, retornos, uma obrigação parcialmente recebida, um convênio a faturar e o relatório mensal. Troque para Miss Fortune Saúde como profissional e compare os recursos disponíveis. |
| `rita@vista-demo.test` | Acesse a recepção da Cali Saúde, consulte a fila, cadastros e agenda. Veja o chat iniciado pela equipe. |
| `operacao@vista-demo.test` | Abra a Administração Vistanology para consultar e testar contratos, categorias, recursos, suporte e situações comerciais. |
| `nina@vista-demo.test`, `davi@vista-demo.test`, `bia@vista-demo.test` | Acesse a mesma clínica com papéis profissionais de medicina, odontologia e fisioterapia. |
| `leo@vista-demo.test`, `sol@vista-demo.test` | Compare a operação pela gerência e pela segunda recepção. |

Use a senha sintética de `%LOCALAPPDATA%\VistanologyOS\dev\demo-password.txt`. O cenário usa nomes, e-mails e documentos fictícios ou vazios. A clínica da Cali inclui dados para demonstrar reserva, lista de espera, atendimento e relatório sem dados reais. Os testes repetíveis criam suas próprias organizações em `vista_test`.

Para testar recuperação, execute `npm run db:verify-restore`. Ele gera um arquivo privado fora do OneDrive, restaura em uma nova base local e compara contagens e políticas. O original permanece disponível.
