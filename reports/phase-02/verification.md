# Evidências da central pessoal · 27 de novembro de 2026

- Migrations `0002` e `0003` aplicadas em desenvolvimento e testes.
- Onze testes de integração passaram. Perfil e fuso persistem. A listagem de sessões omite tokens. A revogação rejeita outra conta. Convites verificam emissor, tenant, cargo, e-mail e expiração. Aceites concorrentes geram um vínculo e um evento de aceite.
- Duas jornadas no Edge passaram. As jornadas acessam os estabelecimentos, perfil, preferências, sessões e convites em desktop e no celular.
- Lint, typecheck, build e checagem das migrations passaram.

Capturas [desktop](desktop-conta.png) e [mobile](mobile-conta.png). Os convites são entregues pela central da conta destinatária. O envio externo de convites depende do módulo de comunicação.
