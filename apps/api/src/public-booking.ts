import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  bookingSettingsInput, bookPublic, cancelPublicReservation, catalogForPublic, clinicSlug, limitPublicBooking,
  confirmPublicAttendance, listSimulatedMessages, moveInput, movePublicReservation, publicAvailability, publicBookingInput, publicToken,
  readBookingSettings, saveBookingSettings, savePublicWhatsapp,
  slotsForManagedReservation, slotsForPublic, viewPublicReservation, daysForPublic, publicMonthAvailability,
  changeSchedulingHold, createSchedulingHold, newSchedulingSession, readSchedulingPolicy, saveSchedulingPolicy,
  schedulingHold, schedulingHoldInput, schedulingHoldMove, schedulingPolicyInput,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope } from './guards.js';

const slugParams = z.object({ slug: clinicSlug });
const tokenBody = z.strictObject({ token: publicToken });

export function registerPublicBooking(app: FastifyInstance, db: Database, auth: Auth, origin: string, secret: string) {
  async function allowed(req: FastifyRequest, reply: FastifyReply, kind: 'read' | 'write' = 'read') {
    if (req.method !== 'GET' && req.headers.origin !== origin) {
      await reply.code(403).send({ message: 'Origem inválida.' });
      return false;
    }
    if (!await limitPublicBooking(db, secret, req.ip, kind)) {
      await reply.header('Retry-After', '60').code(429).send({ message: 'Aguarde um minuto e tente novamente.' });
      return false;
    }
    return true;
  }

  const publicBase = '/api/public/clinics/:slug';
  app.get(publicBase, async (req, reply) => {
    if (!await allowed(req, reply)) return;
    const params = slugParams.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Agendamento online indisponível.' });
    return catalogForPublic(db, params.data.slug);
  });
  app.get(publicBase + '/slots', async (req, reply) => {
    if (!await allowed(req, reply)) return;
    const params = slugParams.safeParse(req.params);
    const query = publicAvailability.safeParse(req.query);
    if (!params.success || !query.success) return reply.code(400).send({ message: 'Confira o serviço, o profissional e a data.' });
    return slotsForPublic(db, params.data.slug, query.data);
  });
  app.post(publicBase + '/availability', async (req, reply) => {
    if (!await allowed(req, reply)) return;
    const params = slugParams.safeParse(req.params), body = publicMonthAvailability.safeParse(req.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Confira o atendimento e o mês.' });
    return daysForPublic(db, params.data.slug, body.data);
  });
  app.post(publicBase + '/appointments', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const params = slugParams.safeParse(req.params);
    const body = publicBookingInput.safeParse(req.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Revise os dados do agendamento.' });
    return bookPublic(db, params.data.slug, body.data, secret, req.id);
  });
  app.post('/api/public/reservations/view', async (req, reply) => {
    if (!await allowed(req, reply)) return;
    const body = tokenBody.safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Reserva indisponível.' });
    return viewPublicReservation(db, body.data.token);
  });
  app.post('/api/public/reservations/cancel', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = tokenBody.safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Reserva indisponível.' });
    return cancelPublicReservation(db, body.data.token, req.id);
  });
  app.post('/api/public/reservations/slots', async (req, reply) => {
    if (!await allowed(req, reply)) return;
    const body = tokenBody.extend({ day: z.iso.date() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a data.' });
    return slotsForManagedReservation(db, body.data.token, body.data.day);
  });
  app.post('/api/public/reservations/move', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = moveInput.extend({ token: publicToken }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a data e o horário.' });
    return movePublicReservation(db, body.data.token, body.data.day, body.data.startsAt, req.id);
  });
  app.post('/api/public/reservations/whatsapp', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = tokenBody.extend({ allowed: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a preferência de comunicação.' });
    return savePublicWhatsapp(db, body.data.token, body.data.allowed, req.id);
  });
  app.post('/api/public/reservations/attendance', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = tokenBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira o link da reserva.' });
    return confirmPublicAttendance(db, body.data.token, req.id);
  });

  const v1 = '/api/public/v1';
  app.post(v1 + '/sessions', async (req, reply) => {
    if (await allowed(req, reply, 'write')) return reply.code(201).send({ session: await newSchedulingSession(db, 'web') });
  });
  app.post(v1 + '/clinics/:slug/holds', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const params = slugParams.safeParse(req.params);
    const session = publicToken.safeParse(req.headers['x-booking-session']);
    const key = z.uuid().safeParse(req.headers['idempotency-key']);
    const body = schedulingHoldInput.safeParse(req.body);
    if (!params.success || !session.success || !key.success || !body.success) {
      return reply.code(400).send({ message: 'Confira a sessão, a chave da solicitação e os dados da reserva.' });
    }
    const result = await createSchedulingHold(db, params.data.slug, body.data, key.data.toLowerCase(), {
      session: session.data, channel: 'web', network: req.ip,
    }, secret, req.id);
    return reply.code(result.replayed ? 200 : 201).send(result.reservation);
  });
  app.post(v1 + '/reservations/view', async (req, reply) => {
    if (!await allowed(req, reply)) return;
    const body = tokenBody.safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Reserva indisponível.' });
    return schedulingHold(db, body.data.token);
  });
  app.post(v1 + '/reservations/cancel', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = tokenBody.safeParse(req.body);
    if (!body.success) return reply.code(404).send({ message: 'Reserva indisponível.' });
    return changeSchedulingHold(db, body.data.token, req.id);
  });
  app.post(v1 + '/reservations/reschedule', async (req, reply) => {
    if (!await allowed(req, reply, 'write')) return;
    const body = schedulingHoldMove.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a reserva, a data e o horário.' });
    const { token, ...appointment } = body.data;
    return changeSchedulingHold(db, token, req.id, appointment);
  });

  const policyBase = '/api/organizations/:organizationId/services/:serviceId/scheduling-policy';
  const policyParams = z.object({ serviceId: z.uuid() });
  app.get(policyBase, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = policyParams.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Procedimento indisponível.' });
    return readSchedulingPolicy(db, scope.actorId, scope.organizationId, params.data.serviceId);
  });
  app.put(policyBase, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = policyParams.safeParse(req.params);
    const body = schedulingPolicyInput.safeParse(req.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Confira os dados da política comercial.' });
    return saveSchedulingPolicy(db, scope.actorId, scope.organizationId, params.data.serviceId, body.data.policy, req.id);
  });

  const staffBase = '/api/organizations/:organizationId/public-booking';
  app.get(staffBase + '/simulated-messages', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return listSimulatedMessages(db, scope.actorId, scope.organizationId);
  });
  app.get(staffBase, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readBookingSettings(db, scope.actorId, scope.organizationId);
  });
  app.put(staffBase, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const body = bookingSettingsInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ message: 'Confira a publicação e os prazos.' });
    return saveBookingSettings(db, scope.actorId, scope.organizationId, body.data, req.id);
  });
}
