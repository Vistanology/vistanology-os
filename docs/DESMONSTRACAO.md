# Demonstração Aurora

Use o [guia do fundador](GUIA_DO_FUNDADOR.md) e o [relatório de fechamento](../reports/v1.2-aurora-final/verification.md). `npm run db:demo` prepara a Clínica Primeiro Dia, atualiza o cenário sintético da Cali e disponibiliza a conta de Administração Vistanology. `npm run dev:local` inicia API, web e worker em modo de demonstração. A preparação preserva dados existentes.

Com a clínica de primeiro dia ainda no onboarding e a fila sintética do dia disponível, execute `node --import tsx scripts/aurora-final-capture.ts` e depois `node --import tsx scripts/aurora-final-gallery.ts` para a revisão no Edge. O capturador prepara uma reserva pública e inicia uma consulta sintética de odontologia se necessário. A URL da reserva fica na pasta privada local. Para preservar a evidência entregue, execute os capturadores em uma cópia de trabalho dedicada.

---

# Demonstração local

Em um clone no Windows, execute `npm ci`, `npm run db:local`, `npm run db:migrate` e `npm run db:demo`. O último comando adiciona somente os registros identificados do cenário em `vista_dev`. Repetir o comando preserva os dados que já existem e adiciona o cenário referente à data atual quando pertinente.

Use `npm run dev:local` para supervisionar os processos. Para demonstrar a instalação da PWA, siga o modo de preview do [Guia do fundador](GUIA_DO_FUNDADOR.md). Abra [Vista Saúde no ambiente local](http://127.0.0.1:5173).

| Conta sintética | Jornada |
|---|---|
| `alex@vista-demo.test` | Acesse Cali Saúde como proprietário e profissional. Confira agenda, recepção, retornos, uma obrigação parcialmente recebida, um convênio a faturar e o relatório mensal. Troque para Miss Fortune Saúde como profissional e compare os recursos disponíveis. |
| `rita@vista-demo.test` | Acesse a recepção da Cali Saúde, consulte a fila, cadastros e agenda. Veja o chat iniciado pela equipe. |
| `operacao@vista-demo.test` | Abra a Administração Vistanology para consultar e testar contratos, categorias, recursos, suporte e situações comerciais. |
| `nina@vista-demo.test`, `davi@vista-demo.test`, `bia@vista-demo.test` | Acesse a mesma clínica com papéis profissionais de medicina, odontologia e fisioterapia. |
| `leo@vista-demo.test`, `sol@vista-demo.test` | Compare a operação pela gerência e pela segunda recepção. |

Use a senha sintética de `%LOCALAPPDATA%\VistanologyOS\dev\demo-password.txt`. O cenário usa nomes, e-mails e documentos fictícios ou vazios. A clínica da Cali inclui dados para demonstrar reserva, lista de espera, atendimento e relatório sem dados reais. Os testes repetíveis criam suas próprias organizações em `vista_test`.

Para testar recuperação, execute `npm run db:verify-restore`. Ele gera um arquivo privado fora do OneDrive, restaura em uma nova base local e compara contagens e políticas. O original permanece disponível.
