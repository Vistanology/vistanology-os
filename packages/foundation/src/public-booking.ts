import { createHash, createHmac } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { appointmentInput, availabilityInput } from './agenda.js';
import { ClinicConflict } from './clinic.js';
import type { Database, DatabaseCommands } from './database.js';
import { patientFields } from './patients.js';
import { auditEvents, clinicSettings, professionalServices, publicBookingSettings, rateLimit, services, simulatedDeliveries } from './schema.js';

export const clinicSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100);
export const publicAvailability = availabilityInput.omit({ appointmentId: true });
export const publicMonthAvailability = publicAvailability.omit({ day: true }).extend({ month: z.iso.date().refine(value => value.endsWith('-01')) });
export const publicBookingInput = appointmentInput.omit({
  patientId: true, eligibilityVerified: true, authorizationRef: true,
}).extend({
  name: patientFields.shape.name,
  phone: patientFields.shape.phone.pipe(z.string()),
  email: patientFields.shape.email,
});
export const publicToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const bookingSettingsInput = z.strictObject({
  active: z.boolean(), minimumNoticeMinutes: z.number().int().min(0).max(43200),
  approvalWorkMinutes: z.number().int().min(15).max(1440).default(120),
  selfServiceCutoffHours: z.number().int().min(0).max(720),
  selected: z.strictObject({ serviceId: z.uuid(), professionalId: z.uuid() }).array().max(200),
});
type Booking = z.infer<typeof publicBookingInput>;

const response = z.object({
  status: z.enum(['pending', 'confirmed', 'cancelled', 'expired']),
  startsAt: z.coerce.date(), approvalDeadline: z.coerce.date().nullable(),
});

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function limitPublicBooking(db: Database, secret: string, address: string, kind: 'read' | 'write') {
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  const privateId = createHmac('sha256', secret).update(address).digest('hex');
  const key = 'public-booking:' + kind + ':' + privateId;
  const [state] = await db.insert(rateLimit).values({ key, count: 1, lastRequest: now }).onConflictDoUpdate({
    target: rateLimit.key,
    set: { count: sql`case when ${rateLimit.lastRequest} = ${now} then ${rateLimit.count} + 1 else 1 end`, lastRequest: now },
  }).returning({ count: rateLimit.count });
  return (state?.count ?? Number.POSITIVE_INFINITY) <= (kind === 'write' ? 10 : 90);
}

export async function catalogForPublic(db: DatabaseCommands, slug: string) {
  const { rows } = await db.execute(sql`select vista_private.public_catalog(${slug}) as catalog`);
  if (!rows[0]?.catalog) throw new AccessError('unavailable');
  return rows[0].catalog;
}

export async function slotsForPublic(db: DatabaseCommands, slug: string, input: z.infer<typeof publicAvailability>) {
  const { rows } = await db.execute(sql`select * from vista_private.public_slots(
    ${slug}, ${input.professionalId}, ${input.serviceId}, ${input.day}, ${input.insurancePlanId ?? null}
  )`);
  return z.array(z.object({ starts_at: z.coerce.date(), ends_at: z.coerce.date() })).parse(rows)
    .map((slot) => ({ startsAt: slot.starts_at, endsAt: slot.ends_at }));
}

export async function daysForPublic(db: Database, slug: string, input: z.infer<typeof publicMonthAvailability>) {
  const { rows } = await db.execute(sql`select * from vista_private.public_availability_days(
    ${slug}, ${input.professionalId}, ${input.serviceId}, ${input.month}, ${input.insurancePlanId ?? null})`);
  return z.array(z.object({ day: z.iso.date(), available: z.boolean() })).parse(rows);
}

export async function bookPublic(db: DatabaseCommands, slug: string, input: Booking, secret: string, correlation: string) {
  const identity = [
    'vistanology-public-booking-v1', slug, input.creationKey, input.serviceId, input.professionalId, input.insurancePlanId,
    input.day, input.startsAt, input.name, input.phone, input.email,
  ];
  const token = createHmac('sha256', secret).update(JSON.stringify(identity)).digest('base64url');
  // A replay can recover the committed reservation even if public booking was subsequently disabled.
  const { rows: [prior] } = await db.execute(sql`select vista_private.public_reservation(${tokenHash(token)}) as booking`);
  if (prior?.booking) return { ...response.parse(prior.booking), manageToken: token };
  const { rows } = await db.execute(sql`select vista_private.book_public(
    ${slug}, ${input.professionalId}, ${input.serviceId}, ${input.day}, ${input.startsAt}, ${input.insurancePlanId ?? null},
    ${input.name}, ${input.phone}, ${input.email}, ${input.creationKey}, ${tokenHash(token)}, ${correlation}
  ) as booked`);
  if (!rows[0]?.booked) throw new ClinicConflict('Este horário está indisponível. Consulte a agenda novamente.');
  const { rows: [current] } = await db.execute(sql`select vista_private.public_reservation(${tokenHash(token)}) as booking`);
  if (!current?.booking) throw new ClinicConflict('O resultado desta reserva não está disponível. Consulte a clínica antes de tentar outra reserva.', 'reservation_result_unavailable');
  return { ...response.parse(current.booking), manageToken: token };
}

export async function viewPublicReservation(db: DatabaseCommands, token: string) {
  const { rows } = await db.execute(sql`select vista_private.public_reservation(${tokenHash(token)}) as booking`);
  if (!rows[0]?.booking) throw new AccessError('unavailable');
  return rows[0].booking;
}

export async function cancelPublicReservation(db: DatabaseCommands, token: string, correlation: string) {
  const { rows } = await db.execute(sql`select vista_private.cancel_public_reservation(${tokenHash(token)}, ${correlation}) as cancelled`);
  if (rows[0]?.cancelled !== true) throw new ClinicConflict('O cancelamento online está indisponível. Entre em contato com a clínica.');
  return { cancelled: true };
}

export async function slotsForManagedReservation(db: DatabaseCommands, token: string, day: string) {
  const { rows } = await db.execute(sql`select * from vista_private.managed_slot_options(${tokenHash(token)}, ${day})`);
  return z.array(z.object({ starts_at: z.coerce.date() })).parse(rows).map((slot) => ({ startsAt: slot.starts_at }));
}

export async function movePublicReservation(db: DatabaseCommands, token: string, day: string, startsAt: string, correlation: string) {
  const { rows } = await db.execute(sql`select vista_private.move_public_reservation(${tokenHash(token)}, ${day}, ${startsAt}, ${correlation}) as moved`);
  if (rows[0]?.moved !== true) throw new ClinicConflict('Não foi possível reagendar. O horário original continua reservado.');
  return { moved: true };
}

export function readBookingSettings(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx, organization) => {
    const [settings] = await tx.select().from(publicBookingSettings).where(eq(publicBookingSettings.organizationId, organizationId));
    const links = await tx.select({
      serviceId: professionalServices.serviceId, professionalId: professionalServices.professionalId,
      publicEnabled: professionalServices.publicEnabled, service: services.name,
    }).from(professionalServices)
      .innerJoin(services, and(eq(services.organizationId, professionalServices.organizationId), eq(services.id, professionalServices.serviceId),
        eq(services.active, true)))
      .where(and(eq(professionalServices.organizationId, organizationId), eq(professionalServices.active, true)));
    const staff = await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`);
    const [clinic] = await tx.select({ step: clinicSettings.step }).from(clinicSettings).where(eq(clinicSettings.organizationId, organizationId));
    return { settings: settings ?? { active: false, minimumNoticeMinutes: 120, approvalWorkMinutes: 120, selfServiceCutoffHours: 48 },
      links, staff: staff.rows, slug: organization.slug, canPublish: clinic?.step === 7 };
  });
}

export function saveBookingSettings(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof bookingSettingsInput>, correlation: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId}, 0))`);
    const { selected, ...configuration } = input;
    if (configuration.active) {
      const [clinic] = await tx.select({ step: clinicSettings.step }).from(clinicSettings).where(eq(clinicSettings.organizationId, organizationId));
      if (clinic?.step !== 7 || !selected.length) throw new ClinicConflict('Conclua a configuração e selecione um serviço para publicar.');
    }
    await tx.update(professionalServices).set({ publicEnabled: false }).where(eq(professionalServices.organizationId, organizationId));
    for (const link of selected) {
      const changed = await tx.update(professionalServices).set({ publicEnabled: true }).where(and(
        eq(professionalServices.organizationId, organizationId), eq(professionalServices.professionalId, link.professionalId),
        eq(professionalServices.serviceId, link.serviceId), eq(professionalServices.active, true),
      )).returning({ id: professionalServices.serviceId });
      if (!changed.length) throw new AccessError('unavailable');
    }
    await tx.insert(publicBookingSettings).values({ organizationId, ...configuration }).onConflictDoUpdate({
      target: publicBookingSettings.organizationId, set: configuration,
    });
    await tx.insert(auditEvents).values({
      organizationId, actorId, correlationId: correlation, action: 'public_booking.settings_updated', resourceId: organizationId,
    });
    return configuration;
  });
}

export function expirePublicReservations(db: Database) {
  return db.execute(sql`select vista_private.expire_public_reservations()`);
}

export async function savePublicWhatsapp(db: Database, token: string, enabled: boolean, correlation: string) {
  const { rows } = await db.execute(sql`select vista_private.public_whatsapp_preference(${tokenHash(token)}, ${enabled}, ${correlation}) as saved`);
  if (rows[0]?.saved !== true) throw new AccessError('unavailable');
  return { saved: true };
}

export async function confirmPublicAttendance(db: Database, token: string, correlation: string) {
  const { rows } = await db.execute(sql`select vista_private.confirm_public_attendance(${tokenHash(token)}, ${correlation}) as confirmed`);
  if (rows[0]?.confirmed !== true) throw new ClinicConflict('A confirmação de presença está indisponível.');
  return { confirmed: true };
}

export function listSimulatedMessages(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    const deliveries = await tx.select({
      id: simulatedDeliveries.eventId, type: simulatedDeliveries.type, recipient: simulatedDeliveries.maskedRecipient,
      content: simulatedDeliveries.content, at: simulatedDeliveries.deliveredAt,
    }).from(simulatedDeliveries).where(eq(simulatedDeliveries.organizationId, organizationId))
      .orderBy(desc(simulatedDeliveries.deliveredAt)).limit(100);
    return deliveries.map((delivery) => ({ ...delivery, status: 'simulated', channel: 'WhatsApp' }));
  });
}
