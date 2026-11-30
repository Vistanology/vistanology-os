import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  adjustPrice, changeClaim, claimInput, financialDashboard, financialHistory, financePolicyInput, financeSearch, methodInput,
  paymentInput, preparePrepayment, priceAdjustmentInput, recordPayment, recordRefund, refundInput, saveFinancialPolicy, savePaymentMethod,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

export function registerFinance(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId/finance';
  const byId = organizationRoute.extend({ id: z.uuid() });

  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return financialDashboard(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/search', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = financeSearch.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira os filtros e o período de vencimento.' });
    return financialDashboard(db, scope.actorId, scope.organizationId, input.data);
  });
  app.get(base + '/:id', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = byId.safeParse(req.params);
    if (!route.success) return reply.code(404).send({ message: 'Obrigação indisponível.' });
    return financialHistory(db, scope.actorId, scope.organizationId, route.data.id);
  });
  app.post(base + '/prepare', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = z.strictObject({ appointmentId: z.uuid() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Escolha um agendamento confirmado.' });
    return preparePrepayment(db, scope.actorId, scope.organizationId, body.data.appointmentId, req.id);
  });
  app.post(base + '/:id/receipt', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = byId.safeParse(req.params);
    const body = paymentInput.safeParse(req.body);
    if (!route.success || !body.success) return reply.code(400).send({ message: 'Confira os dados do recebimento.' });
    return recordPayment(db, scope.actorId, scope.organizationId, route.data.id, body.data, req.id);
  });
  app.post(base + '/:id/refund', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = byId.safeParse(req.params);
    const body = refundInput.safeParse(req.body);
    if (!route.success || !body.success) return reply.code(400).send({ message: 'Confira os dados do estorno.' });
    return recordRefund(db, scope.actorId, scope.organizationId, route.data.id, body.data, req.id);
  });
  app.put(base + '/:id/price', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = byId.safeParse(req.params);
    const body = priceAdjustmentInput.safeParse(req.body);
    if (!route.success || !body.success) return reply.code(400).send({ message: 'Confira o valor e a justificativa.' });
    return adjustPrice(db, scope.actorId, scope.organizationId, route.data.id, body.data, req.id);
  });
  app.put(base + '/:id/claim', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = byId.safeParse(req.params);
    const body = claimInput.safeParse(req.body);
    if (!route.success || !body.success) return reply.code(400).send({ message: 'Confira a etapa do faturamento e a justificativa.' });
    return changeClaim(db, scope.actorId, scope.organizationId, route.data.id, body.data, req.id);
  });
  app.put(base + '/methods', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = methodInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Informe uma forma de pagamento válida.' });
    return savePaymentMethod(db, scope.actorId, scope.organizationId, body.data, req.id);
  });
  app.put(base + '/policy', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = financePolicyInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a política de recebimento.' });
    return saveFinancialPolicy(db, scope.actorId, scope.organizationId, body.data, req.id);
  });
}
