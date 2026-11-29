import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { createBookedAppointment, appointmentInput } from './agenda.js';
import { ClinicConflict } from './clinic.js';
import type { Database } from './database.js';
import { appointments, auditEvents, patients, returnRequests, staffNotifications } from './schema.js';

export const returnChoice = z.discriminatedUnion('unit', [
  z.strictObject({ unit: z.enum(['days', 'weeks', 'months']), span: z.number().int().min(1).max(365),
    billing: z.enum(['free', 'charged', 'insurance', 'review']), minutes: z.number().int().min(5).max(480), examReview: z.boolean() }),
  z.strictObject({ unit: z.literal('date'), date: z.iso.date(), billing: z.enum(['free', 'charged', 'insurance', 'review']),
    minutes: z.number().int().min(5).max(480), examReview: z.boolean() }),
]);
export const encounterFinish = z.strictObject({ return: returnChoice.nullable() });
export const returnBooking = appointmentInput.omit({ patientId: true, professionalId: true, creationKey: true });
export const receptionEvents = ['reception.arrived', 'reception.no_show', 'reception.started', 'reception.completed'] as const;

export function receptionForDay(db: Database, actorId: string, organizationId: string, day?: string, ownOnly = false) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.view, async (tx, org, grants) => {
    const canSeeAll = grants.has(organizationPermissions.receptionView);
    const own = grants.has(organizationPermissions.encounterOwn);
    if (!canSeeAll && !own) throw new AccessError('missing-permission');
    const { rows: dateRows } = await tx.execute(sql`select (statement_timestamp() at time zone ${org.timeZone})::date::text as today`);
    const today = z.iso.date().parse(dateRows[0]?.today);
    const selected = day ?? today;
    const { rows } = await tx.execute(sql`select * from vista_private.reception_rows(${organizationId}, ${selected}) where (${ownOnly} = false or own_booked)`);
    return {
      rows, day: selected, today, timeZone: org.timeZone,
      canCheckIn: !ownOnly && grants.has(organizationPermissions.receptionCheckIn), canAttend: own,
    };
  });
}

export function checkInOrRecordAbsence(
  db: Database, actorId: string, organizationId: string, appointmentId: string, absence: boolean, correlation: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.receptionCheckIn, async (tx) => {
    const { rows } = await tx.execute(sql`select vista_private.reception_arrival(
      ${organizationId}, ${appointmentId}, ${absence}, ${correlation}
    ) as recorded`);
    if (rows[0]?.recorded !== true) throw new ClinicConflict('O agendamento não está disponível para esse registro.');
    return { recorded: true };
  });
}

export function startEncounter(db: Database, actorId: string, organizationId: string, appointmentId: string, correlation: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.encounterOwn, async (tx) => {
    const { rows } = await tx.execute(sql`select vista_private.start_administrative_encounter(
      ${organizationId}, ${appointmentId}, ${correlation}
    ) as started`);
    if (rows[0]?.started !== true) throw new ClinicConflict('Registre a chegada e confira sua fila antes de iniciar.');
    return { started: true };
  });
}

export function completeEncounter(
  db: Database, actorId: string, organizationId: string, appointmentId: string,
  followUp: z.infer<typeof returnChoice> | null, correlation: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.encounterOwn, async (tx) => {
    const span = followUp && 'span' in followUp ? followUp.span : null;
    const date = followUp && 'date' in followUp ? followUp.date : null;
    const { rows } = await tx.execute(sql`select vista_private.complete_administrative_encounter(
      ${organizationId}, ${appointmentId}, ${followUp?.unit ?? null}, ${span}, ${date},
      ${followUp?.billing ?? null}, ${followUp?.minutes ?? null}, ${followUp?.examReview ?? false}, ${correlation}
    ) as completed`);
    if (rows[0]?.completed !== true) throw new ClinicConflict('Confira o estado do atendimento e a configuração do retorno.');
    return { completed: true };
  });
}

export function readReturns(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx, org) => {
    const rows = await tx.select({
      id: returnRequests.id, targetDate: returnRequests.targetDate, billing: returnRequests.billing,
      examReview: returnRequests.examReview, minutes: returnRequests.suggestedMinutes, appointmentId: returnRequests.appointmentId,
      professionalId: appointments.professionalId, serviceId: appointments.serviceId, service: appointments.serviceLabel,
      insurancePlanId: appointments.insurancePlanId, patient: patients.name,
    }).from(returnRequests).innerJoin(appointments, and(eq(appointments.organizationId, returnRequests.organizationId),
      eq(appointments.id, returnRequests.encounterId)))
      .leftJoin(patients, and(eq(patients.organizationId, appointments.organizationId), eq(patients.id, appointments.patientId)))
      .where(eq(returnRequests.organizationId, organizationId)).orderBy(returnRequests.targetDate, returnRequests.id).limit(100);
    return { rows, timeZone: org.timeZone };
  });
}

export function bookReturn(
  db: Database, actorId: string, organizationId: string, returnId: string,
  input: z.infer<typeof returnBooking>, correlation: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId}, 0))`);
    const where = and(eq(returnRequests.organizationId, organizationId), eq(returnRequests.id, returnId));
    const [pending] = await tx.select().from(returnRequests).where(where).for('update');
    if (!pending) throw new AccessError('unavailable');
    if (pending.appointmentId) return { appointmentId: pending.appointmentId };
    const [origin] = await tx.select().from(appointments).where(and(
      eq(appointments.organizationId, organizationId), eq(appointments.id, pending.encounterId),
    ));
    if (!origin) throw new AccessError('unavailable');
    if (pending.billing === 'insurance' && input.insurancePlanId !== origin.insurancePlanId) {
      throw new ClinicConflict('Confirme o mesmo convênio registrado para este retorno.');
    }
    const booked = await createBookedAppointment(tx, actorId, organizationId, {
      ...input, patientId: origin.patientId, professionalId: origin.professionalId, creationKey: returnId,
    }, correlation);
    await tx.update(returnRequests).set({ appointmentId: booked.id }).where(where);
    await tx.insert(auditEvents).values({
      organizationId, actorId, action: 'return.booked', resourceId: returnId, correlationId: correlation,
    });
    return { appointmentId: booked.id };
  });
}

export function recipientUpdates(db: Database, actorId: string, organizationId: string, after?: Date) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.view, async (tx) =>
    tx.select({ id: staffNotifications.id, event: staffNotifications.event, createdAt: staffNotifications.createdAt })
      .from(staffNotifications).where(and(
        eq(staffNotifications.organizationId, organizationId), eq(staffNotifications.userId, actorId),
        after ? gt(staffNotifications.createdAt, after) : undefined,
      )).orderBy(desc(staffNotifications.createdAt), desc(staffNotifications.id)).limit(30));
}
