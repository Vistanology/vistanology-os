# Arquitetura

Agenda e Vista Pay compartilham a intenção financeira e aplicam a confirmação mediante consulta independente. O worker reserva o despacho e persiste o consumo da autorização antes da chamada comercial. A resposta perdida permanece indeterminada para conciliação. Uma emissão em atraso não altera o prazo vigente da agenda.

A central administrativa usa uma projeção PostgreSQL com controle por estabelecimento e produto. As APIs devolvem apenas a configuração observável e os lançamentos autorizados. O painel Aline usa a mesma sessão institucional e componentes isolados dentro da rota local.

[Arquitetura Vista Pay](../infinitepay/architecture.md) · [Motor conversacional](../phase-03/engine.md)
