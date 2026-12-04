import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { limitPublicBooking, publicToken } from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import {
  acceptPaymentEvent, listPayments, payListing, paymentDetails, paymentIntegrationReadiness, paymentEvent, paymentReviews, payPublicInput, publicPayment, refundRequest, requestPaymentRefund,
} from '../../../packages/foundation/src/pay.js';
import { acceptCheckoutEvent, checkoutNotification, checkoutWebhookToken } from '../../../packages/foundation/src/pay-checkout.js';
import { commandExternalRefund, confirmManualPix, externalRefund, manualReceipt } from '../../../packages/foundation/src/pay-manual.js';
import { simulateTeamDemoReceipt } from '../../../packages/foundation/src/pay-demo.js';
import { clinicScope } from './guards.js';

const connectionParams = z.object({ connection: z.uuid() });
const intentParams = z.object({ intentId: z.uuid() });
const webhookToken = z.string().min(32).max(255).regex(/^[^\s]+$/);

export function registerPay(app: FastifyInstance, db: Database, auth: Auth, origin: string, secret: string, alineDemo = false) {
  const publicHandler = (create: boolean) => async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.headers.origin !== origin) return reply.code(403).send({ message: 'Origem inválida.' });
    if (!await limitPublicBooking(db, secret, req.ip, create ? 'write' : 'read')) {
      return reply.header('Retry-After', '60').code(429).send({ message: 'Aguarde um minuto e tente novamente.' });
    }
    const input = payPublicInput.safeParse(req.body);
    const session = publicToken.safeParse(req.headers['x-booking-session']);
    if (!input.success || !session.success) return reply.code(400).send({ message: 'Confira a sessão e a reserva.' });
    const result = await publicPayment(db, input.data.token, session.data, create, req.id);
    return reply.code(create ? 202 : 200).send(result);
  };

  app.post('/api/public/v1/payments/request', publicHandler(true));
  app.post('/api/public/v1/payments/view', publicHandler(false));

  app.post('/api/webhooks/asaas/:connection', { bodyLimit: 24_576 }, async (req, reply) => {
    const params = connectionParams.safeParse(req.params);
    const token = webhookToken.safeParse(req.headers['asaas-access-token']);
    if (!params.success || !token.success || token.data.startsWith('$aact_')) return reply.code(401).send();
    const event = paymentEvent.safeParse(req.body);
    if (!event.success) return reply.code(400).send();
    if (!await acceptPaymentEvent(db, params.data.connection, token.data, event.data)) return reply.code(401).send();
    return reply.code(200).send({ accepted: true });
  });

  app.post('/api/webhooks/infinitepay/:connection/:routeToken', { bodyLimit: 16_384 }, async (req, reply) => {
    const params = connectionParams.extend({ routeToken: checkoutWebhookToken }).safeParse(req.params);
    const event = checkoutNotification.safeParse(req.body);
    if (!params.success || !event.success) return reply.code(400).send();
    if (!await limitPublicBooking(db, secret, req.ip, 'read')) return reply.header('Retry-After', '60').code(429).send();
    if (!await acceptCheckoutEvent(db, params.data.connection, params.data.routeToken, event.data)) return reply.code(400).send();
    return reply.code(200).send({ accepted: true });
  });

  const base = '/api/organizations/:organizationId/vista-pay';
  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const cursor = payListing.safeParse(req.query);
    if (!cursor.success) return reply.code(400).send({ message: 'Confira a paginação.' });
    return listPayments(db, scope.actorId, scope.organizationId, cursor.data);
  });

  app.get(base + '/integrations', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    return paymentIntegrationReadiness(db,scope.actorId,scope.organizationId);
  });

  app.get(base + '/reviews', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const cursor = payListing.safeParse(req.query);
    if (!cursor.success) return reply.code(400).send({ message: 'Confira a paginação.' });
    return paymentReviews(db, scope.actorId, scope.organizationId, cursor.data);
  });
  app.get(base + '/intents/:intentId', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = intentParams.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Intenção indisponível.' });
    return paymentDetails(db, scope.actorId, scope.organizationId, params.data.intentId);
  });

  if (alineDemo) app.post(base+'/intents/:intentId/simulate-receipt',async (req,reply) => {
    const scope = await clinicScope(auth,origin,req,reply);
    if (!scope) return;
    const params = intentParams.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message:'Intenção indisponível.' });
    if (!await simulateTeamDemoReceipt(db,scope.actorId,scope.organizationId,params.data.intentId,req.id)) {
      return reply.code(409).send({ message:'A cobrança simulada ainda não está disponível.' });
    }
    return reply.code(202).send({ accepted:true });
  });

  app.post(base + '/intents/:intentId/manual-receipt', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = intentParams.safeParse(req.params), evidence = manualReceipt.safeParse(req.body);
    if (!params.success || !evidence.success) return reply.code(400).send({ message: 'Confira o recebimento no extrato.' });
    return confirmManualPix(db, scope.actorId, scope.organizationId, params.data.intentId, evidence.data, req.id);
  });

  app.post(base + '/intents/:intentId/external-refunds', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = intentParams.safeParse(req.params), command = externalRefund.safeParse(req.body);
    if (!params.success || !command.success) return reply.code(400).send({ message: 'Confira a conciliação da devolução.' });
    return commandExternalRefund(db, scope.actorId, scope.organizationId, params.data.intentId, command.data, req.id);
  });

  app.post(base + '/intents/:intentId/refunds', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = intentParams.safeParse(req.params), input = refundRequest.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira o pedido de estorno.' });
    const refund = await requestPaymentRefund(db, scope.actorId, scope.organizationId, params.data.intentId, input.data, req.id);
    return reply.code(202).send(refund);
  });
}
