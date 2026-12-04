# Evidências Omega

Capturas de Edge em loopback com dados sintéticos. Os endereços da demonstração estão no [guia do fundador](../../docs/project-aline/omega/FOUNDER_GUIDE.md).

- `agenda-<largura>.png` acompanha a abertura entre 320 e 1.920 px.
- `iphone-*.png` acompanha horários, dados, sinal e confirmação com iPhone 14 emulado no Edge.
- `equipe-*.png` acompanha agenda, visão semanal, atendimento, pagamentos, conciliação, integrações e configurações.
- [Medições de navegador](browser-metrics.json), [repetição com capturas ampliadas](browser-metrics-repeat.json) e [amostra de domínio](domain-metrics.json).
- [Preservação histórica, políticas e restauração](integrity.json).

As capturas são reproduzíveis com a demonstração e o worker sintético ativos. Execute `npm run build:aline-demo` e depois `node --import tsx scripts/omega-visual-check.ts`. A medição compilada usa um preview estático temporário em loopback.

Aprovação visual e teste em aparelho físico continuam pendentes. As evidências não contêm pagamento externo.
