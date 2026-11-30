import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  addGuestWaitlist, addStaffWaitlist, confirmWaitlistOffer, limitPublicBooking, offerToken, publicToken, readWaitlist,
  saveWaitlistSettings, viewGuestWaitlist, viewWaitlistOffer, waitlistRequest, waitlistSettingsInput, waitlistSearch,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope } from './guards.js';

export function registerWaitlist(app: FastifyInstance, db: Database, auth: Auth, origin: string, secret: string) {
  async function allowed(req: FastifyRequest, reply: FastifyReply, mode: 'read' | 'write') {
    if (req.headers.origin !== origin) {
      await reply.code(403).send({ message: 'Origem inválida.' });
      return false;
    }
    if (!await limitPublicBooking(db, secret, req.ip, mode)) {
      await reply.header('Retry-After', '60').code(429).send({ message: 'Aguarde um minuto e tente novamente.' });
      return false;
    }
    return true;
  }

  const base = '/api/organizations/:organizationId/waitlist';
  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readWaitlist(db, scope.actorId, scope.organizationId, secret);
  });
  app.post(base + '/search', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = waitlistSearch.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a busca e a página da lista de espera.' });
    return readWaitlist(db, scope.actorId, scope.organizationId, secret, body.data);
  });
  app.put(base + '/settings', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = waitlistSettingsInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a estratégia e os prazos da lista de espera.' });
    return saveWaitlistSettings(db, scope.actorId, scope.organizationId, body.data, req.id);
  });
  app.post(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = waitlistRequest.extend({ appointmentId: z.uuid() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a consulta e o horário desejado.' });
    return addStaffWaitlist(db, scope.actorId, scope.organizationId, body.data.appointmentId, body.data, req.id);
  });

  const guest = '/api/public/reservations/waitlist';
  app.post(guest + '/view', async (req, reply) => {
    if (!await allowed(req, reply, 'read')) return;
    const body = z.strictObject({ token: publicToken }).safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Reserva indisponível.' });
    return viewGuestWaitlist(db, body.data.token, secret);
  });
  app.post(guest, async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = waitlistRequest.extend({ token: publicToken }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira o horário desejado.' });
    return addGuestWaitlist(db, body.data.token, body.data, req.id);
  });
  app.post('/api/public/offers/view', async (req, reply) => {
    if (!await allowed(req, reply, 'read')) return;
    const body = z.strictObject({ token: offerToken }).safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Oferta indisponível.' });
    return viewWaitlistOffer(db, body.data.token, secret);
  });
  app.post('/api/public/offers/accept', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = z.strictObject({ token: offerToken }).safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Oferta indisponível.' });
    return confirmWaitlistOffer(db, body.data.token, secret, req.id);
  });
}
