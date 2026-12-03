# Guia do fundador — Vistanology OS Aurora

Use este ambiente local com pessoas, contatos e organizações sintéticos. Execute os comandos no PowerShell, na raiz do projeto.

```powershell
npm run db:local
npm run db:migrate
npm run db:demo
npm run dev:local
```

O último comando mantém API, web e worker no mesmo terminal. Em outro terminal, execute `npm run dev:status` e confirme `database`, `supervisor`, `api`, `worker` e `web` em `true`. Abra o [Vistanology OS local](http://127.0.0.1:5173). Para encerrar, use Ctrl+C no terminal de `dev:local`. Para iniciar outro dia, rode `db:local` se necessário e `dev:local` novamente. A supervisão é um processo local em primeiro plano.

As contas abaixo usam a senha sintética criada no computador, em `%LOCALAPPDATA%\VistanologyOS\dev\demo-password.txt`. Use `Win+R` e cole o caminho para localizar o arquivo. Use perfis separados no Edge para manter mais de um cargo aberto.

A senha foi substituída e as sessões anteriores das contas sintéticas foram revogadas. Entre novamente com a senha vigente. Registre a sua avaliação no [checklist de aceite](CHECKLIST_ACEITE_FUNDADOR.md).

| Conta | Onde entrar | O que exercitar |
|---|---|---|
| `primeiro-dia@vista-demo.test` | Clínica Primeiro Dia · Demonstração | Propriedade e implantação de clínica vazia, com contrato sintético ativo |
| `alex@vista-demo.test` | Cali Saúde e Miss Fortune Saúde | Propriedade e operação completa na Cali, papel profissional na Miss Fortune |
| `rita@vista-demo.test` | Cali Saúde | Recepção, cadastro administrativo, agenda e conversa da recepção |
| `nina@vista-demo.test` | Cali Saúde | Estação profissional de medicina, consultas e finalização |
| `davi@vista-demo.test`, `bia@vista-demo.test` | Cali Saúde | Odontologia e fisioterapia, conforme o vínculo |
| `leo@vista-demo.test`, `sol@vista-demo.test` | Cali Saúde | Gerência e segunda recepção |
| `operacao@vista-demo.test` | Administração Vistanology | Organizações, contratos, recursos, limites, suporte, eventos e auditoria da plataforma |

## A. Começar do zero

1. Entre como `primeiro-dia@vista-demo.test`, abra o card Vista Saúde da Clínica Primeiro Dia e selecione **Configurar clínica**.
2. Avance pelas seis etapas. Use uma clínica pequena em São Paulo, atendimento particular e convênio e horário de 08h a 17h. Assinale que a proprietária atende se quiser agendar para ela mesma.
3. No catálogo, crie Medicina e o procedimento `Primeira consulta`, 30 minutos. Vincule o serviço à profissional. Em **Equipe e cargos**, consulte o vínculo de proprietária. Em **Convidar pessoas**, use uma segunda conta local verificada para praticar a delegação.
4. Em **Convênios**, registre `Convênio Fictício Fundador` e o plano `Plano Local`. Configure a condição do procedimento se desejar experimentar esse atendimento.
5. Ajuste o expediente em **Mudanças de horário**. Em **Pacientes**, cadastre `Pessoa Sintética Fundador`, com identificação `FUNDADOR-001` e contato vazio. Em **Agenda**, crie uma consulta em horário disponível para a pessoa e o procedimento.

`npm run db:demo` preserva a configuração e os registros existentes. Para repetir o primeiro dia, o operador pode criar uma segunda organização sintética com outro identificador e vincular à conta de primeiro dia.

## B. Clínica em operação

1. Entre como Alex, abra Cali Saúde e confira **Visão da clínica**. Em **Agenda**, alterne entre dia, semana e mês. Use a data local do último `db:demo` para a carga recém-preparada.
2. Abra o [agendamento público da Cali Saúde](http://127.0.0.1:5173/agendar/cali-saude) em outra janela. Use `Pessoa Sintética Reserva` e `(00) 90000-0101`. Escolha um serviço e horário oferecidos, revise e reserve. Abra **Gerenciar minha reserva** na confirmação. O link é individual e deve ficar na janela da demonstração.
3. Na agenda clínica, localize as reservas pendentes e os detalhes de aprovação quando aplicável. Na recepção de Rita, consulte a fila e registre chegada para um agendamento do dia. Em **Minha estação**, abra um atendimento atribuído à conta profissional e finalize com retorno. O cenário da galeria usa Davi, com atendimento de odontologia em andamento. Se houver uma consulta aberta numa data anterior, consulte **Data e filtros** na estação e finalize o atendimento anterior pelo fluxo normal antes de iniciar outro.
4. Em **Retornos**, consulte os pedidos. Em **Lista de espera**, veja os horários desejados e a elegibilidade. Em **Convênios**, explore operadora, plano e condições. Em **Financeiro**, abra uma obrigação e confira valor, recebimento e saldo. A competência anterior também está disponível em **Relatórios mensais**.
5. Em **Chat interno**, abra **Rotina da recepção**. Os avisos clínicos aparecem no sino e no Hub. Troque para Miss Fortune no seletor e observe as aplicações e permissões do outro vínculo.

## C. Administração empresarial

Entre como `operacao@vista-demo.test` e abra **Administração Vistanology**. Na visão geral, confira os totais. Em **Organizações**, localize a clínica de teste, abra **Dados comerciais** e observe o contrato ativo. Em **Cadastro e recursos**, veja limites, habilitações e situação. Use uma organização sintética criada para a demonstração de suspensão/reativação, preserve a clínica que estiver em uso por outra pessoa. Consulte **Contratos**, **Pagamentos administrativos**, **Eventos operacionais** e **Auditoria** para acompanhar as alterações registradas.

## Aparência, PWA e mobile

Escolha **Aurora Light** ou **Aurora Night** no login ou no menu da conta. No Edge, use F12 e a barra de dispositivos para 390 × 844 px. O menu **Mais** abre os módulos da clínica no layout móvel. Para testar instalação e cache, gere `npm run build` e encerre `dev:local` com Ctrl+C. Em um terminal, defina `$env:VISTA_SIMULATED_ONLY='1'` e rode `npm run serve:api`. Em outro, rode `npm run preview --workspace @vistanology/web -- --port 5173 --strictPort`. Abra o endereço local no Edge e use a opção de instalação do navegador quando estiver disponível. Encerre os dois processos com Ctrl+C para retornar a `dev:local`.

## Mensagens e recuperação

Avisos de reserva podem ser inspecionados em **Avisos simulados** no gerenciamento. Os fluxos de conta escrevem links de teste em `%LOCALAPPDATA%\VistanologyOS\dev\mail`. Mantenha esses links no ambiente privado. A supervisão local inibe Web Push externo. Para reproduzir a base demonstrativa, repita `npm run db:demo` de forma aditiva. Para testar recuperação, use `npm run db:verify-restore`. O comando cria um dump privado e restaura uma base separada. Guarde o caminho e o hash na sua máquina.

## Roteiro de cinco minutos

| Tempo | O que mostrar |
|---|---|
| 0:00–0:35 | Abra o Aurora Hub como Alex. Mostre os aplicativos, entre na Cali e leia o painel. |
| 0:35–1:20 | Alterne dia e semana na agenda. Passe para a janela de agendamento público, exiba a revisão e abra uma reserva sintética preparada. |
| 1:20–2:35 | Mostre a fila de Rita e a estação de Davi em duas janelas já assinadas. Finalize o atendimento sintético com uma sugestão de retorno e mostre o resultado. |
| 2:35–3:35 | Consulte a lista de espera e um convênio ativo. Abra um recebimento administrativo e mostre o saldo. |
| 3:35–4:30 | Reduza para 390 px, abra **Mais**, mostre a recepção e alterne para Night. |
| 4:30–5:00 | Volte ao seletor e abra Miss Fortune. Mostre a mudança de vínculo e as opções disponíveis. |
