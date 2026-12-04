import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Auth } from '../../../packages/foundation/src/index.js';
import { alineDemoSlug, simulateDemoReceipt } from '../../../packages/foundation/src/pay-demo.js';
import { clinicScope } from './guards.js';
import { allowedTemplate, changeHandoff, handoffCommand, queueHandoffTemplate, readHandoff } from '../../../packages/foundation/src/reception-handoff.js';
import type { Database } from '../../../packages/foundation/src/database.js';
import { clinicSlug, limitPublicBooking, publicToken } from '../../../packages/foundation/src/public-booking.js';
import { openReception, readReception, receptionAction, receptionTurn } from '../../../packages/foundation/src/reception-engine.js';

const clinic = z.object({ slug: clinicSlug });
const capability = z.strictObject({ token: publicToken });
const message = capability.extend({ key: z.uuid(), action: receptionAction });

export function registerReceptionEngine(app: FastifyInstance, db: Database, auth: Auth, origin: string, secret: string, alineDemo = false) {
  const base = '/api/public/v1/clinics/:slug/reception';
  app.post(base + '/start', async (req, reply) => {
    if (req.headers.origin !== origin) return reply.code(403).send();
    const params = clinic.safeParse(req.params);
    if (!params.success) return reply.code(404).send();
    if (!await limitPublicBooking(db, secret, req.ip, 'write')) return reply.header('Retry-After','60').code(429).send();
    const result = await openReception(db, params.data.slug, 'web', secret);
    return reply.code(201).send(result);
  });
  app.post(base + '/view', async (req, reply) => {
    if (req.headers.origin !== origin) return reply.code(403).send();
    const params = clinic.safeParse(req.params), input = capability.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send();
    if (!await limitPublicBooking(db, secret, req.ip, 'read')) return reply.header('Retry-After','60').code(429).send();
    return readReception(db, params.data.slug, input.data.token, 'web', secret, req.id);
  });
  app.post(base + '/messages', { bodyLimit: 8192 }, async (req, reply) => {
    if (req.headers.origin !== origin) return reply.code(403).send();
    const params = clinic.safeParse(req.params), input = message.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send();
    if (!await limitPublicBooking(db, secret, 'reception:' + req.ip, 'read')) return reply.header('Retry-After','60').code(429).send();
    return receptionTurn(db, params.data.slug, input.data.token, 'web', input.data.action, {
      key: input.data.key, secret, network: req.ip, trace: req.id,
    });
  });

  if (alineDemo) app.post('/api/local/aline-demo/simulate-payment', async (req, reply) => {
    if (req.headers.origin !== origin) return reply.code(403).send();
    const input = capability.safeParse(req.body);
    if (!input.success) return reply.code(400).send();
    if (!await limitPublicBooking(db, secret, 'aline-demo:' + req.ip, 'write')) return reply.header('Retry-After','60').code(429).send();
    const view = await readReception(db,alineDemoSlug,input.data.token,'web',secret,req.id);
    if (view.payment?.provider !== 'simulated' || !await simulateDemoReceipt(db,view.payment.id)) {
      return reply.code(409).send({ message:'A cobrança simulada ainda não está disponível.' });
    }
    return reply.code(202).send({ accepted:true });
  });

  const staff = '/api/organizations/:organizationId/reception-conversations';
  const chatId = z.object({ conversation: z.uuid() });
  app.get(staff, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    return readHandoff(db, scope.actorId, scope.organizationId, null);
  });
  app.get(staff + '/:conversation', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = chatId.safeParse(req.params);
    if (!params.success) return reply.code(404).send();
    return readHandoff(db, scope.actorId, scope.organizationId, params.data.conversation);
  });
  app.post(staff + '/:conversation', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = chatId.safeParse(req.params), input = handoffCommand.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send();
    return changeHandoff(db, scope.actorId, scope.organizationId, params.data.conversation, input.data, secret, req.id);
  });

  app.post(staff + '/:conversation/whatsapp-template', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = chatId.safeParse(req.params), input = allowedTemplate.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send();
    return queueHandoffTemplate(db, scope.actorId, scope.organizationId, params.data.conversation, input.data, req.id);
  });
}
