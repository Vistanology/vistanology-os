# Estado da implementação

| Fase | Estado | Evidência |
|---|---|---|
| 00 · Planejamento e preservação | Verificada | Commit `0e91e24`, hash do anexo e matriz inicial. |
| 01 · Fundação | Implementada e testada localmente | PostgreSQL 18.7, sessão persistente, vínculos e permissões, entitlements, RLS, auditoria, outbox, worker e seeds. Nove testes de integração e duas jornadas no Edge. |
| 02 · Vistanology OS | Parcialmente funcional | Autenticação na interface e seletor de estabelecimentos ligado à API. Faltam convites, perfil, sessões na interface e evolução da central. |
| 03–12 | Planejadas | O plano aprovado registra cada etapa e critério de aceite. |

A demonstração local cobre a fundação. A demonstração comercial do Vista Saúde, a homologação externa e a produção estão pendentes. E-mail de verificação e recuperação usa caixa local simulada.
