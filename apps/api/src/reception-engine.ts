import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Database } from '../../../packages/foundation/src/database.js';
import { clinicSlug, limitPublicBooking, publicToken } from '../../../packages/foundation/src/public-booking.js';
import { openReception, readReception, receptionAction, receptionTurn } from '../../../packages/foundation/src/reception-engine.js';

const clinic = z.object({ slug: clinicSlug });
const capability = z.strictObject({ token: publicToken });
const message = capability.extend({ key: z.uuid(), action: receptionAction });

export function registerReceptionEngine(app: FastifyInstance, db: Database, origin: string, secret: string) {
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
}
