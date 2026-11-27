import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  addScheduleWindow, availabilityChangeInput, clinicProfile, clinicProfileInput, decideAvailabilityChange,
  logClinicContext, readAvailabilityRequests, removeScheduleWindow, submitAvailabilityChange,
  scheduleWindowInput, scheduleWindowsForDay, updateClinicProfile,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

export function registerClinicSettings(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId';
  app.get(base + '/clinic/settings', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return clinicProfile(db, scope.actorId, scope.organizationId);
  });
  app.put(base + '/clinic/settings', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = clinicProfileInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira os dados da clínica e a faixa de funcionamento.' });
    return updateClinicProfile(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.post(base + '/clinic/context', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.strictObject({ event: z.enum(['opened', 'closed']) }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira o contexto do estabelecimento.' });
    return logClinicContext(db, scope.actorId, scope.organizationId, input.data.event, req.id);
  });
  app.get(base + '/clinic/availability-changes', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readAvailabilityRequests(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/clinic/availability-changes', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = availabilityChangeInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira o tipo, o motivo e os horários propostos.' });
    return submitAvailabilityChange(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.patch(base + '/clinic/availability-changes/:id', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = organizationRoute.extend({ id: z.uuid() }).safeParse(req.params);
    const parsed = z.strictObject({ decision: z.enum(['approved', 'rejected']) }).safeParse(req.body);
    if (!params.success || !parsed.success) return reply.code(400).send({ message: 'Confira a proposta e a decisão.' });
    return decideAvailabilityChange(db, scope.actorId, scope.organizationId, params.data.id, parsed.data.decision, req.id);
  });
  app.get(base + '/agenda/windows', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = z.object({ day: z.iso.date() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ message: 'Informe a data da agenda.' });
    return scheduleWindowsForDay(db, scope.actorId, scope.organizationId, parsed.data.day);
  });
  app.post(base + '/agenda/windows', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = scheduleWindowInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira a data, o intervalo e o profissional da exceção.' });
    return addScheduleWindow(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.delete(base + '/agenda/windows/:id', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = organizationRoute.extend({ id: z.uuid() }).safeParse(req.params);
    if (!parsed.success) return reply.code(404).send({ message: 'Horário indisponível.' });
    return removeScheduleWindow(db, scope.actorId, scope.organizationId, parsed.data.id, req.id);
  });
}
