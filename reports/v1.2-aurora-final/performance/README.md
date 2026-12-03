# FIN-H — desempenho local

Reprodução com PostgreSQL local ativo, a partir da raiz do projeto.

```powershell
npm run build
node --import tsx scripts/aurora-performance.mjs --after
```

O executor cria uma base `vista_bench_<id>`, aplica as migrations e insere os quatro cenários de volume. Nenhuma amostra usa `vista_dev` ou `vista_test`. A API é iniciada a partir do JavaScript compilado em uma porta efêmera de loopback. As consultas HTTP usam uma sessão real da conta sintética. O banco da rodada fica disponível para reprodução dos planos.

O resultado registra a primeira requisição e 32 requisições subsequentes em quatro clientes por operação. Em login, são três amostras individuais para respeitar os limites da aplicação. A primeira requisição inclui aquecimento do processo onde ele existe. O PostgreSQL e a cache do sistema permanecem ativos. O p99 não é estimado com 32 amostras.

O contador SQL observa chamadas do driver, incluindo comandos transacionais e de contexto. As instruções executadas dentro de funções PostgreSQL não entram individualmente nesse número. O consumo de CPU e RSS reflete o processo Node da API e do executor. O worker é medido em uma rodada própria, com 400 eventos sintéticos disponíveis e a mesma função usada no processo de produção.

A agenda e pacientes recebem os volumes definidos na diretiva. A recepção consulta o dia com oito agendamentos por profissional, e as obrigações correspondem a 10% do volume histórico. Relatórios têm uma competência fechada em cada organização. Messenger, avisos e lista de espera medem a consulta com resultados vazios, sem extrapolar desempenho com alto volume nessas áreas. As amostras medem respostas HTTP, incluindo o corpo, sem temporizar a renderização no navegador.

## Ambiente e linha de base

Windows 11 Home, AMD Ryzen 7 3700X, 16 CPUs lógicas, 31,9 GiB de RAM, Node 26.13.0 e PostgreSQL 18.7. A rodada de referência usou `f38c3ca`, levou 273 segundos e ocupou 286,8 MB no banco. O pool da API manteve quatro conexões, limite oito, sem espera observada. O pico de RSS foi 277,1 MiB e o processo Node consumiu 14,25 segundos de CPU. As respostas HTTP foram 200. O worker processou 400 eventos sintéticos em 881 ms, aproximadamente 454 eventos/s.

## Otimizações

| Operação aquecida na clínica grande | p95 antes | p95 depois |
|---|---:|---:|
| Busca de pacientes | 11.197 ms | 36 ms |
| Paginação de pacientes | 103 ms | 15 ms |
| Agenda diária | 429 ms | 252 ms |
| Agenda semanal | 2.906 ms | 1.646 ms |
| Financeiro | 506 ms | 500 ms |

A rodada posterior levou 113 segundos e também retornou zero erros HTTP. A agenda semanal segue como caminho mais lento. O worker processou os mesmos 400 eventos em 1.099 ms, aproximadamente 364 eventos/s. As duas medições do worker são amostras isoladas sem alteração nessa implementação.

A política de leitura de pacientes avaliava o direito ao produto e a permissão para cada linha examinada. A migration 0055 verifica essas condições uma vez por instrução e mantém a comparação de cada linha com a organização selecionada na transação. Na mesma base de 50 mil pacientes, sob `vista_app`, três execuções SQL passaram de 9.131–9.732 ms para 21–25 ms. As duas políticas devolveram os mesmos IDs, na mesma ordem. O artefato `patient-plan-comparison.json` contém tempos e planos, sem a lista de IDs.

Para repetir o comparativo de planos, execute o script de carga sem `--after` em um checkout isolado de `f38c3ca` com o executor deste lote e seu build. Disponibilize o JSON produzido no diretório de resultados do checkout atual e execute `node --import tsx scripts/aurora-patient-plan.ts`. O comparador aplica a migration nova exclusivamente à base temporária de referência. Use uma base ainda na versão de 55 migrations para cada reprodução. Compare os novos artefatos em uma cópia de trabalho para preservar os resultados originais.

O workspace autenticado agora é um chunk carregado sob demanda. O JavaScript inicial passou de 500,85 kB para 273,72 kB, de 136,29 para 83,63 kB em gzip. O chunk tardio acrescenta 229,02 kB ao entrar. A PWA passou o teste de atualização e preservou a política de cache offline.
