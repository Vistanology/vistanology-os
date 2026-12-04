import { and, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database, Transaction } from './database.js';
import { acceptedPlans, insuranceTerms } from './insurance.js';
import { appointments, appointmentHistory, auditEvents, clinicSettings, insuranceEligibility, outbox, patients, professionalServices, scheduleBlocks, scheduleWindows, services } from './schema.js';
import { lockShift } from './schedules.js';

const date = z.iso.date();
const dateAndStart = { day: date, startsAt: z.iso.datetime({ offset: true }) };
export const localDay = z.object({ day: date });
export const agendaRange = localDay.extend({ through: date.optional() }).refine(({ day, through }) =>
  !through || (through >= day && (Date.parse(through) - Date.parse(day)) / 86_400_000 <= 30));
export const availabilityInput = localDay.extend({
  professionalId: z.uuid(), serviceId: z.uuid(), appointmentId: z.uuid().optional(), insurancePlanId: z.uuid().optional(),
});
export const appointmentInput = z.strictObject({
  ...dateAndStart, serviceId: z.uuid(), professionalId: z.uuid(), patientId: z.uuid(), creationKey: z.uuid(),
  insurancePlanId: z.uuid().optional(), eligibilityVerified: z.boolean().optional(), authorizationRef: z.string().trim().min(2).max(100).optional(),
});
export const moveInput = z.strictObject(dateAndStart);
export const reasonInput = z.strictObject({ reason: z.string().trim().min(2).max(240) });
export const bookingBlockInput = reasonInput.extend({ day: date, professionalId: z.uuid().nullable() });
export const serviceLinkInput = z.strictObject({ serviceId: z.uuid(), professionalId: z.uuid(), active: z.boolean().default(true) });
export const agendaEvents = [
  'appointment.booked', 'appointment.rescheduled', 'appointment.cancelled', 'appointment.requested', 'appointment.approved', 'appointment.expired',
  'appointment.reminder', 'appointment.attendance_confirmed', 'appointment.whatsapp_opt_in',
] as const;

type SlotQuery = z.infer<typeof availabilityInput>;
type NewAppointment = z.infer<typeof appointmentInput>;
const profile = z.object({ id: z.uuid(), name: z.string() }).array();
const slot = z.object({ starts_at: z.coerce.date(), ends_at: z.coerce.date(), user_id: z.uuid() });

const appointmentData = {
  id: appointments.id, patientId: appointments.patientId, serviceId: appointments.serviceId, serviceLabel: appointments.serviceLabel,
  professionalId: appointments.professionalId, startsAt: appointments.startsAt, endsAt: appointments.endsAt,
  status: appointments.status, insurancePlanId: appointments.insurancePlanId, approvalDeadline: appointments.approvalDeadline,
  pendingReason: appointments.pendingReason, holdExpiresAt: appointments.holdExpiresAt,
};

function dayStart(day: string, timeZone: string) {
  return sql`(${day}::date::timestamp AT TIME ZONE ${timeZone})`;
}

function dayEnd(day: string, timeZone: string) {
  return sql`((${day}::date + 1)::timestamp AT TIME ZONE ${timeZone})`;
}

export function lockAgenda(tx: Transaction, organizationId: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId}, 0))`);
}

function lockAppointmentShift(tx: Transaction, organizationId: string, membershipId: string, day: string) {
  return lockShift(tx, { organizationId, membershipId, weekday: new Date(day + 'T00:00:00Z').getUTCDay() || 7 });
}

async function slots(tx: Transaction, organizationId: string, query: SlotQuery) {
  const [settings] = await tx.select({ careMode: clinicSettings.careMode, opensAt: clinicSettings.opensAt, closesAt: clinicSettings.closesAt }).from(clinicSettings)
    .where(eq(clinicSettings.organizationId, organizationId));
  const mode = settings?.careMode ?? 'particular';
  if ((query.insurancePlanId && mode === 'particular') || (!query.insurancePlanId && mode === 'insurance')) return [];
  if (query.insurancePlanId && !await insuranceTerms(tx, organizationId, query.insurancePlanId, query.serviceId, query.professionalId)) return [];
  const result = await tx.execute(sql`select * from vista_private.available_appointment_slots(
    ${organizationId}, ${query.professionalId}, ${query.serviceId}, ${query.day}, ${query.appointmentId ?? null}
  )`);
  return slot.array().parse(result.rows);
}

async function selectSlot(tx: Transaction, organizationId: string, query: SlotQuery, time: string) {
  const start = new Date(time).getTime();
  const options = await slots(tx, organizationId, query);
  const selected = options.find((entry) => entry.starts_at.getTime() === start);
  if (!selected) throw new ClinicConflict('Este horário está indisponível. Escolha outro horário.');
  return selected;
}

async function lockProfessionalSlot(tx: Transaction, organizationId: string, query: SlotQuery, time: string) {
  const initial = await selectSlot(tx, organizationId, query, time);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'professional-occupancy:' + initial.user_id}, 0))`);
  return selectSlot(tx, organizationId, query, time);
}

async function recordAppointment(
  tx: Transaction, organizationId: string, actorId: string, appointmentId: string, correlationId: string,
  action: 'booked' | 'rescheduled' | 'cancelled' | 'approved', previousStart: Date | null, nextStart: Date | null, reason?: string,
) {
  await tx.insert(appointmentHistory).values({ organizationId, appointmentId, actorId, action, previousStart, nextStart, reason });
  const type = 'appointment.' + action;
  await tx.insert(auditEvents).values({ organizationId, actorId, action: type, resourceId: appointmentId, correlationId });
  await tx.insert(outbox).values({ organizationId, type, resourceId: appointmentId, correlationId });
}

export function agendaForDay(db: Database, actorId: string, organizationId: string, day: string, through = day) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx, org, grants) => {
    const dayRows = await tx.select({ ...appointmentData, patientName: patients.name }).from(appointments)
      .leftJoin(patients, and(eq(patients.id, appointments.patientId), eq(patients.organizationId, appointments.organizationId)))
      .where(and(eq(appointments.organizationId, organizationId),
        gte(appointments.startsAt, dayStart(day, org.timeZone)), lt(appointments.startsAt, dayEnd(through, org.timeZone))))
      .orderBy(appointments.startsAt);
    const catalog = await tx.select({ id: services.id, name: services.name, specialtyId: services.specialtyId }).from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.active, true))).orderBy(services.name);
    const staff = await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`);
    const links = await tx.select({ serviceId: professionalServices.serviceId, professionalId: professionalServices.professionalId })
      .from(professionalServices).where(and(eq(professionalServices.organizationId, organizationId), eq(professionalServices.active, true)));
    const blocks = await tx.select({ id: scheduleBlocks.id, reason: scheduleBlocks.reason, professionalId: scheduleBlocks.professionalId })
      .from(scheduleBlocks).where(and(eq(scheduleBlocks.organizationId, organizationId), eq(scheduleBlocks.day, day)));
    const plans = await acceptedPlans(tx, organizationId);
    const [settings] = await tx.select({ careMode: clinicSettings.careMode, opensAt: clinicSettings.opensAt, closesAt: clinicSettings.closesAt }).from(clinicSettings)
      .where(eq(clinicSettings.organizationId, organizationId));
    const weekday = new Date(day + 'T12:00:00Z').getUTCDay() || 7;
    const { rows: workHours } = await tx.execute<{ professional_id: string; opens_at: string; closes_at: string }>(sql`
      select * from vista_private.agenda_work_hours(${organizationId}, ${weekday})`);
    const hours = workHours.map((entry) => ({ professionalId: entry.professional_id, opensAt: entry.opens_at, closesAt: entry.closes_at }));
    const windows = await tx.select({ professionalId: scheduleWindows.professionalId, type: scheduleWindows.type,
      beginsAt: scheduleWindows.beginsAt, endsAt: scheduleWindows.endsAt, reason: scheduleWindows.reason })
      .from(scheduleWindows).where(and(eq(scheduleWindows.organizationId, organizationId), or(eq(scheduleWindows.day, day), eq(scheduleWindows.weekday, weekday))));
    const insuranceLinks = await tx.select({
      planId: insuranceEligibility.planId, serviceId: insuranceEligibility.serviceId, professionalId: insuranceEligibility.professionalId,
      authorizationRequired: insuranceEligibility.authorizationRequired,
    }).from(insuranceEligibility).where(and(eq(insuranceEligibility.organizationId, organizationId), eq(insuranceEligibility.active, true)));
    return {
      rows: dayRows, staff: profile.parse(staff.rows), services: catalog, links, blocks, timeZone: org.timeZone,
      plans, insuranceLinks, careMode: settings?.careMode ?? 'particular', hours, windows,
      clinicHours: { opensAt: settings?.opensAt ?? '08:00', closesAt: settings?.closesAt ?? '17:00' },
      canConfigure: grants.has(organizationPermissions.configureClinic),
    };
  });
}

export function availableSlots(db: Database, actorId: string, organizationId: string, query: SlotQuery) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    const result = await slots(tx, organizationId, query);
    return result.map(({ starts_at, ends_at }) => ({ startsAt: starts_at, endsAt: ends_at }));
  });
}

export function linkProfessionalService(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof serviceLinkInput>,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await lockAgenda(tx, organizationId);
    const [service] = await tx.select({ id: services.id }).from(services).where(and(
      eq(services.organizationId, organizationId), eq(services.id, input.serviceId), eq(services.active, true),
    ));
    const { rows } = await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`);
    if (!service || !profile.parse(rows).some((person) => person.id === input.professionalId)) throw new AccessError('unavailable');
    await tx.insert(professionalServices).values({ organizationId, ...input }).onConflictDoUpdate({
      target: [professionalServices.organizationId, professionalServices.professionalId, professionalServices.serviceId],
      set: { active: input.active },
    });
    return { linked: input.active };
  });
}

export function bookAppointment(
  db: Database, actorId: string, organizationId: string, input: NewAppointment, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage,
    (tx) => createBookedAppointment(tx, actorId, organizationId, input, correlationId));
}

export async function createBookedAppointment(
  tx: Transaction, actorId: string, organizationId: string, input: NewAppointment, correlationId: string,
) {
    await lockAgenda(tx, organizationId);
    const [existing] = await tx.select(appointmentData).from(appointments).where(and(
      eq(appointments.organizationId, organizationId), eq(appointments.creationKey, input.creationKey),
    ));
    if (existing) return existing;
    const [patient] = await tx.select({ id: patients.id }).from(patients).where(and(
      eq(patients.organizationId, organizationId), eq(patients.id, input.patientId),
    ));
    const [service] = await tx.select({ name: services.name }).from(services).where(and(
      eq(services.organizationId, organizationId), eq(services.id, input.serviceId),
    ));
    if (!patient || !service) throw new AccessError('unavailable');
    const terms = input.insurancePlanId
      ? await insuranceTerms(tx, organizationId, input.insurancePlanId, input.serviceId, input.professionalId)
      : undefined;
    if (input.insurancePlanId && (!terms || !input.eligibilityVerified || (terms.authorizationRequired && !input.authorizationRef))) {
      throw new ClinicConflict('Confirme a elegibilidade e a autorização exigida para este convênio.');
    }
    await lockAppointmentShift(tx, organizationId, input.professionalId, input.day);
    const selected = await lockProfessionalSlot(tx, organizationId, input, input.startsAt);
    const [appointment] = await tx.insert(appointments).values({
      organizationId, patientId: input.patientId, professionalId: input.professionalId, serviceId: input.serviceId,
      creationKey: input.creationKey, professionalUserId: selected.user_id, startsAt: selected.starts_at,
      endsAt: selected.ends_at, serviceLabel: service.name,
      insurancePlanId: input.insurancePlanId, insuranceAmountCents: terms?.amountCents,
      insuranceExpectedDays: terms?.expectedDays, insuranceAuthorizationRef: terms ? input.authorizationRef : undefined,
    }).returning(appointmentData);
    if (!appointment) throw new Error('O agendamento não foi registrado.');
    await recordAppointment(tx, organizationId, actorId, appointment.id, correlationId, 'booked', null, appointment.startsAt);
    return appointment;
}

export const paidAppointmentChange = z.discriminatedUnion('action', [
  moveInput.extend({ action:z.literal('reschedule') }),
  reasonInput.extend({ action:z.literal('cancel') }),
]);

export function changePaidAppointment(db: Database, actorId: string, organizationId: string, appointmentId: string,
  command: z.infer<typeof paidAppointmentChange>, correlation: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx, _org, grants) => {
    if (command.action==='cancel' && !grants.has(organizationPermissions.financeAdjust)) throw new AccessError('missing-permission');
    const { rows: [item] } = await tx.execute(sql`select vista_private.pay_manage_confirmed(
      ${organizationId},${appointmentId},${command.action==='reschedule' ? command.day : null},
      ${command.action==='reschedule' ? command.startsAt : null},
      ${command.action==='cancel' ? command.reason : null},${correlation}) as changed`);
    if (!item?.changed) throw new ClinicConflict('Não foi possível alterar esta reserva com sinal.', 'paid_change_unavailable');
    return item.changed;
  });
}

export function moveAppointment(
  db: Database, actorId: string, organizationId: string, appointmentId: string, input: z.infer<typeof moveInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    await lockAgenda(tx, organizationId);
    const where = and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId));
    const [current] = await tx.select(appointmentData).from(appointments).where(where);
    if (!current) throw new AccessError('unavailable');
    if (current.pendingReason === 'payment_hold' || current.status !== 'confirmed' || current.startsAt <= new Date()) {
      throw new ClinicConflict('O agendamento não pode ser reagendado.');
    }
    if (current.startsAt.getTime() === new Date(input.startsAt).getTime()) return current;
    await lockAppointmentShift(tx, organizationId, current.professionalId, input.day);
    const selected = await lockProfessionalSlot(tx, organizationId, {
      ...input, ...current, insurancePlanId: current.insurancePlanId ?? undefined, appointmentId,
    }, input.startsAt);
    const [updated] = await tx.update(appointments).set({ startsAt: selected.starts_at, endsAt: selected.ends_at })
      .where(where).returning(appointmentData);
    if (!updated) throw new AccessError('unavailable');
    await recordAppointment(tx, organizationId, actorId, appointmentId, correlationId, 'rescheduled', current.startsAt, updated.startsAt);
    return updated;
  });
}

export function cancelAppointment(
  db: Database, actorId: string, organizationId: string, appointmentId: string, reason: string, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    await lockAgenda(tx, organizationId);
    const where = and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId));
    const [current] = await tx.select(appointmentData).from(appointments).where(where);
    if (!current) throw new AccessError('unavailable');
    if (current.status === 'cancelled') return current;
    if (current.pendingReason === 'payment_hold' && current.status === 'confirmed') {
      throw new ClinicConflict('Esta reserva confirmada requer tratamento financeiro.', 'payment_hold');
    }
    if (current.status === 'expired' || (current.status === 'pending' && current.approvalDeadline && current.approvalDeadline <= new Date())) {
      throw new ClinicConflict('A solicitação já expirou.');
    }
    if (current.startsAt <= new Date()) throw new ClinicConflict('O horário do agendamento já começou.');
    const [updated] = await tx.update(appointments).set({ status: 'cancelled' }).where(and(where,
      sql`${appointments.status} IN ('pending', 'confirmed') AND
        (${appointments.status} <> 'pending' OR coalesce(${appointments.holdExpiresAt}, ${appointments.approvalDeadline}) > clock_timestamp())`,
    )).returning(appointmentData);
    if (!updated) throw new ClinicConflict('A solicitação não está disponível para cancelamento.');
    await recordAppointment(tx, organizationId, actorId, appointmentId, correlationId, 'cancelled', current.startsAt, null, reason);
    return updated;
  });
}

export function approveAppointment(
  db: Database, actorId: string, organizationId: string, appointmentId: string,
  input: { eligibilityVerified?: boolean; authorizationRef?: string }, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    await lockAgenda(tx, organizationId);
    const where = and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId));
    const [current] = await tx.select(appointmentData).from(appointments).where(where);
    if (!current) throw new AccessError('unavailable');
    if (current.pendingReason === 'payment_hold') throw new ClinicConflict('Esta reserva aguarda pagamento verificado.', 'payment_hold');
    if (current.status === 'confirmed') return current;
    if (current.status !== 'pending' || !current.approvalDeadline || current.approvalDeadline <= new Date()) {
      throw new ClinicConflict('A solicitação não está mais pendente de aprovação.');
    }
    if (current.insurancePlanId) {
      const terms = await insuranceTerms(tx, organizationId, current.insurancePlanId, current.serviceId, current.professionalId);
      if (!terms || !input.eligibilityVerified || (terms.authorizationRequired && !input.authorizationRef)) {
        throw new ClinicConflict('Confirme a elegibilidade e a autorização exigida para este convênio.');
      }
    }
    const [updated] = await tx.update(appointments).set({
      status: 'confirmed', insuranceAuthorizationRef: current.insurancePlanId ? input.authorizationRef : undefined,
    }).where(and(where, eq(appointments.status, 'pending'), sql`${appointments.approvalDeadline} > clock_timestamp()`)).returning(appointmentData);
    if (!updated) throw new ClinicConflict('A solicitação não está mais pendente de aprovação.');
    await recordAppointment(tx, organizationId, actorId, appointmentId, correlationId, 'approved', current.startsAt, current.startsAt);
    return updated;
  });
}

export function patientAppointments(db: Database, actorId: string, organizationId: string, patientId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    const [patient] = await tx.select({ id: patients.id }).from(patients).where(and(
      eq(patients.organizationId, organizationId), eq(patients.id, patientId),
    ));
    if (!patient) throw new AccessError('unavailable');
    return tx.select(appointmentData).from(appointments).where(and(
      eq(appointments.organizationId, organizationId), eq(appointments.patientId, patientId),
    )).orderBy(sql`${appointments.startsAt} DESC`).limit(100);
  });
}

export function addScheduleBlock(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof bookingBlockInput>,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx, org) => {
    await lockAgenda(tx, organizationId);
    if (input.professionalId) {
      const staff = await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`);
      if (!profile.parse(staff.rows).some((person) => person.id === input.professionalId)) throw new AccessError('unavailable');
    }
    const [existing] = await tx.select({ id: appointments.id }).from(appointments).where(and(
      eq(appointments.organizationId, organizationId), inArray(appointments.status, ['pending', 'confirmed']),
      input.professionalId ? eq(appointments.professionalId, input.professionalId) : undefined,
      gte(appointments.startsAt, dayStart(input.day, org.timeZone)), lt(appointments.startsAt, dayEnd(input.day, org.timeZone)),
    )).limit(1);
    if (existing) throw new ClinicConflict('Reagende os atendimentos deste dia antes de bloqueá-lo.');
    await tx.insert(scheduleBlocks).values({ organizationId, ...input }).onConflictDoNothing();
    return { blocked: true };
  });
}

export function removeScheduleBlock(db: Database, actorId: string, organizationId: string, id: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await lockAgenda(tx, organizationId);
    await tx.delete(scheduleBlocks).where(and(eq(scheduleBlocks.organizationId, organizationId), eq(scheduleBlocks.id, id)));
    return { removed: true };
  });
}
