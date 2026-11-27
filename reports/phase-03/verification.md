# Evidências do Vista Saúde Core · 27 de novembro de 2026

| Verificação | Resultado |
|---|---|
| PostgreSQL | Migrations `0004` a `0007` aplicadas em desenvolvimento e teste. |
| Integração | 14 testes passaram. A suíte cobre onboarding concorrente e retomada, vínculo profissional do proprietário, edição do catálogo, especialidade alheia rejeitada e aprovação concorrente sem duplicação. |
| Navegador | Duas jornadas no Edge em 1440×900 e 390×844. A clínica conclui as seis etapas após recarregar, cadastra serviço e registra a aprovação de horário na interface. |
| Ferramentas | Lint, typecheck, build, checagem de migrations e auditoria do npm passaram. |

O conflito de chaves React encontrado na primeira revisão do navegador foi corrigido. A jornada passou a verificar erros de renderização.

A visão da clínica mostra apenas a organização selecionada. Capturas de [onboarding no celular](mobile-onboarding.png), [catálogo no desktop](desktop-catalogo.png) e [aprovação no celular](mobile-aprovacao.png).
