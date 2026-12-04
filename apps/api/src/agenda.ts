import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  addScheduleBlock, agendaForDay, agendaRange, appointmentInput, approveAppointment, availabilityInput, availableSlots, bookAppointment, bookingBlockInput,
  cancelAppointment, linkProfessionalService, moveAppointment, moveInput, patientAppointments, reasonInput,
  removeScheduleBlock, serviceLinkInput,
} from '../../../packages/foundation/src/index.js';
import { changePaidAppointment, paidAppointmentChange } from '../../../packages/foundation/src/agenda.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

export function registerAgenda(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId/agenda';
  const byId = organizationRoute.extend({ id: z.uuid() });
  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = agendaRange.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ message: 'Informe a data da agenda.' });
    return agendaForDay(db, scope.actorId, scope.organizationId, parsed.data.day, parsed.data.through);
  });
  app.get(base + '/slots', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = availabilityInput.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira a data, o profissional e o serviço.' });
    return availableSlots(db, scope.actorId, scope.organizationId, parsed.data);
  });
  app.post(base + '/links', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = serviceLinkInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Escolha profissional e serviço.' });
    return linkProfessionalService(db, scope.actorId, scope.organizationId, parsed.data);
  });
  app.post(base + '/appointments', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = appointmentInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Revise os dados do agendamento.' });
    return bookAppointment(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.post(base + '/appointments/:id/paid-change', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params), input = paidAppointmentChange.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message:'Confira a alteração da reserva.' });
    return changePaidAppointment(db, scope.actorId, scope.organizationId, params.data.id, input.data, req.id);
  });
  app.post(base + '/appointments/:id/reschedule', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Agendamento indisponível.' });
    const parsed = moveInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Revise a data e o horário.' });
    return moveAppointment(db, scope.actorId, scope.organizationId, params.data.id, parsed.data, req.id);
  });
  app.post(base + '/appointments/:id/cancel', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Agendamento indisponível.' });
    const parsed = reasonInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Informe o motivo do cancelamento.' });
    return cancelAppointment(db, scope.actorId, scope.organizationId, params.data.id, parsed.data.reason, req.id);
  });
  app.post(base + '/appointments/:id/approve', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Agendamento indisponível.' });
    const parsed = z.strictObject({
      eligibilityVerified: z.boolean().optional(), authorizationRef: z.string().trim().min(2).max(100).optional(),
    }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira os dados da aprovação.' });
    return approveAppointment(db, scope.actorId, scope.organizationId, params.data.id, parsed.data, req.id);
  });
  app.get('/api/organizations/:organizationId/patients/:id/appointments', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Paciente indisponível.' });
    return patientAppointments(db, scope.actorId, scope.organizationId, params.data.id);
  });
  app.post(base + '/blocks', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = bookingBlockInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira o dia e o motivo do bloqueio.' });
    return addScheduleBlock(db, scope.actorId, scope.organizationId, parsed.data);
  });
  app.delete(base + '/blocks/:id', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Bloqueio indisponível.' });
    return removeScheduleBlock(db, scope.actorId, scope.organizationId, params.data.id);
  });
}
