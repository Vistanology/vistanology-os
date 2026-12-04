# Evidências locais Nexus

Captação em Edge com dados sintéticos da agenda, recepção, Vista Pay e conciliação. A demonstração em loopback usa PostgreSQL e o provedor financeiro simulado. A recepção bidirecional em WhatsApp foi verificada separadamente pelo teste de integração com webhook assinado e transporte Graph simulado.

- [Recepção em desktop](equipe-recepcao.png) e [recepção em mobile](equipe-recepcao-mobile.png).
- [Agenda semanal](equipe-semana.png), [Vista Pay](equipe-pagamentos.png), [conciliação](equipe-conciliacao.png) e [integrações](equipe-integracoes.png).
- [Métricas](browser-metrics.json) e [regressão](../../docs/project-aline/nexus/REGRESSION.md).

O Edge abriu a agenda nas dez larguras de 320 a 1.920 px sem rolagem horizontal. Na amostra de abertura compilada, com CPU 4× mais lenta, latência de 150 ms e download de 1,6 Mbps, o LCP ficou em 1,144 s, o heap em aproximadamente 3,21 MiB e foram observadas duas tarefas longas. O intervalo compilado do Omega foi 1,044–1,112 s, medido separadamente. Estes são cenários de laboratório. O pacote inicial Nexus ficou em 74,31 kB gzip. As medições de domínio Omega de pré-reserva e recebimento permanecem como referência.

O axe não encontrou violações nas amostras de identificação e recepção. Aparelho físico, revisão assistiva manual e aceite visual permanecem pendentes. Para repetir localmente, com API, web e worker financeiro simulados ativos:

```powershell
npm run build:aline-demo
node --import tsx scripts/omega-visual-check.ts --nexus
```

O parâmetro `--nexus` usa este diretório de evidências.
