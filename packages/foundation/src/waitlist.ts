import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database } from './database.js';
import { appointments, auditEvents, patients, waitlistEntries, waitlistOffers, waitlistOpportunities, waitlistSettings } from './schema.js';

export const waitlistRequest = z.strictObject({ day: z.iso.date(), time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/) });
export const waitlistSettingsInput = z.strictObject({
  active: z.boolean(), strategy: z.enum(['chronological', 'simultaneous']),
  responseMinutes: z.number().int().min(5).max(1440), minimumNoticeMinutes: z.number().int().min(1).max(43200),
});
export const offerToken = z.string().regex(/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
export const waitlistEvent = 'waitlist.offered';
export const waitlistSearch = z.strictObject({
  page: z.number().int().min(1).max(100000).default(1),
  search: z.string().trim().max(100).default(''),
  status: z.enum(['all', 'waiting', 'accepted', 'cancelled']).default('all'),
});
type Desired = z.infer<typeof waitlistRequest>;

function signature(secret: string, id: string) {
  return createHmac('sha256', secret).update('vistanology-waitlist-offer-v1:' + id).digest('base64url');
}

function offerKey(secret: string, id: string) {
  return id + '.' + signature(secret, id);
}

function signedOfferId(secret: string, token: string) {
  const [id, signed] = token.split('.');
  if (!id || !signed || !z.uuid().safeParse(id).success || signed.length !== 43
    || !timingSafeEqual(Buffer.from(signature(secret, id)), Buffer.from(signed))) throw new AccessError('unavailable');
  return id;
}

function hashReservation(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function readWaitlist(db: Database, actorId: string, organizationId: string, secret: string, filters = waitlistSearch.parse({})) {
  const query = waitlistSearch.parse(filters);
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx, org, grants) => {
    const [settings] = await tx.select().from(waitlistSettings).where(eq(waitlistSettings.organizationId, organizationId));
    const bookings = await tx.select({ id: appointments.id, startsAt: appointments.startsAt, service: appointments.serviceLabel, patient: patients.name })
      .from(appointments).leftJoin(patients, and(eq(patients.organizationId, appointments.organizationId), eq(patients.id, appointments.patientId)))
      .where(and(eq(appointments.organizationId, organizationId), eq(appointments.status, 'confirmed'),
        gt(appointments.startsAt, sql`statement_timestamp()`), sql`strpos(lower(coalesce(${patients.name}, '')), lower(${query.search})) > 0`))
      .orderBy(appointments.startsAt, appointments.id).limit(101);
    const entries = await tx.select({
      id: waitlistEntries.id, appointmentId: waitlistEntries.appointmentId, desiredStart: waitlistEntries.desiredStart,
      status: waitlistEntries.status, patient: patients.name, original: appointments.startsAt, service: appointments.serviceLabel, createdAt: waitlistEntries.createdAt, professionalId: appointments.professionalId,
    }).from(waitlistEntries).innerJoin(appointments, and(eq(appointments.organizationId, waitlistEntries.organizationId),
      eq(appointments.id, waitlistEntries.appointmentId)))
      .leftJoin(patients, and(eq(patients.organizationId, appointments.organizationId), eq(patients.id, appointments.patientId)))
      .where(and(eq(waitlistEntries.organizationId, organizationId),
        query.status === 'all' ? undefined : eq(waitlistEntries.status, query.status),
        sql`strpos(lower(coalesce(${patients.name}, '')), lower(${query.search})) > 0`))
      .orderBy(sql`${waitlistEntries.createdAt} DESC`, waitlistEntries.id).limit(51).offset((query.page - 1) * 50);
    const page = entries.slice(0, 50);
    const offers = await tx.select({
      id: waitlistOffers.id, entryId: waitlistOffers.entryId,
      status: sql<'pending' | 'accepted' | 'expired' | 'closed'>`CASE
        WHEN ${waitlistOffers.status} = 'pending' AND ${waitlistOffers.expiresAt} <= statement_timestamp() THEN 'expired'
        WHEN ${waitlistOffers.status} = 'pending' AND (${waitlistEntries.status} <> 'waiting' OR ${waitlistOpportunities.status} <> 'open') THEN 'closed'
        ELSE ${waitlistOffers.status} END`,
      startsAt: waitlistOpportunities.startsAt, expiresAt: waitlistOffers.expiresAt,
    }).from(waitlistOffers).innerJoin(waitlistOpportunities, and(eq(waitlistOpportunities.organizationId, waitlistOffers.organizationId),
      eq(waitlistOpportunities.id, waitlistOffers.opportunityId)))
      .innerJoin(waitlistEntries, and(eq(waitlistEntries.organizationId, waitlistOffers.organizationId), eq(waitlistEntries.id, waitlistOffers.entryId)))
      .where(and(eq(waitlistOffers.organizationId, organizationId), inArray(waitlistOffers.entryId, page.map(entry => entry.id))))
      .orderBy(waitlistOffers.createdAt, waitlistOffers.id);
    const staff = await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`);
    const names = new Map(z.array(z.object({ id: z.uuid(), name: z.string() })).parse(staff.rows).map(person => [person.id, person.name]));
    const { rows: [clock] } = await tx.execute<{ now: Date }>(sql`select clock_timestamp() as now`);
    return {
      settings: settings ?? { active: false, strategy: 'chronological', responseMinutes: 30, minimumNoticeMinutes: 120 },
      bookings: bookings.slice(0, 100), bookingHasMore: bookings.length > 100,
      entries: page.map(({ professionalId, ...entry }) => ({ ...entry, professionalName: names.get(professionalId) ?? null })),
      pageInfo: { page: query.page, pageSize: 50, hasNext: entries.length > 50 },
      offers: offers.filter(offer => offer.status === 'pending').map(offer => ({ ...offer, token: offerKey(secret, offer.id) })),
      offerHistory: offers.filter(offer => offer.status !== 'pending').map(offer => ({ ...offer, token: null })),
      serverNow: z.coerce.date().parse(clock?.now).toISOString(),
      timeZone: org.timeZone, canConfigure: grants.has(organizationPermissions.configureClinic),
    };
  });
}

export function saveWaitlistSettings(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof waitlistSettingsInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId}, 0))`);
    await tx.insert(waitlistSettings).values({ organizationId, ...input }).onConflictDoUpdate({
      target: waitlistSettings.organizationId, set: input,
    });
    await tx.insert(auditEvents).values({
      organizationId, actorId, correlationId, resourceId: organizationId, action: 'waitlist.settings_updated',
    });
    return input;
  });
}

export function addStaffWaitlist(
  db: Database, actorId: string, organizationId: string, appointmentId: string, input: Desired, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.agendaManage, async (tx) => {
    const { rows } = await tx.execute(sql`select vista_private.staff_waitlist_add(
      ${organizationId}, ${appointmentId}, ${input.day}, ${input.time}, ${correlationId}
    ) as id`);
    if (!rows[0]?.id) throw new ClinicConflict('Escolha um horário anterior que seja compatível com a consulta.');
    return { id: rows[0].id };
  });
}

export async function addGuestWaitlist(db: Database, token: string, input: Desired, correlationId: string) {
  const { rows } = await db.execute(sql`select vista_private.guest_waitlist_add(
    ${hashReservation(token)}, ${input.day}, ${input.time}, ${correlationId}
  ) as id`);
  if (!rows[0]?.id) throw new ClinicConflict('Escolha um horário anterior que seja compatível com a consulta.');
  return { id: rows[0].id };
}

export async function viewGuestWaitlist(db: Database, token: string, secret: string) {
  const { rows } = await db.execute(sql`select vista_private.guest_waitlist_view(${hashReservation(token)}) as state`);
  if (!rows[0]?.state) throw new AccessError('unavailable');
  const entry = z.object({
    canJoin: z.boolean().nullable(), desiredStart: z.string().nullable(),
    offers: z.object({ id: z.uuid(), startsAt: z.string(), expiresAt: z.string() }).array(),
  }).parse(rows[0].state);
  return { ...entry, canJoin: !!entry.canJoin, offers: entry.offers.map(({ id, ...offer }) => ({ ...offer, token: offerKey(secret, id) })) };
}

export async function viewWaitlistOffer(db: Database, token: string, secret: string) {
  const id = signedOfferId(secret, token);
  const { rows } = await db.execute(sql`select vista_private.waitlist_offer_view(${id}) as offer`);
  if (!rows[0]?.offer) throw new AccessError('unavailable');
  return rows[0].offer;
}

export async function confirmWaitlistOffer(db: Database, token: string, secret: string, correlationId: string) {
  const id = signedOfferId(secret, token);
  const { rows } = await db.execute(sql`select vista_private.waitlist_confirm(${id}, ${correlationId}) as starts_at`);
  const start = rows[0]?.starts_at;
  if (!start) throw new ClinicConflict('A oferta está indisponível. Seu horário original continua reservado.');
  return { startsAt: z.coerce.date().parse(start) };
}

export async function distributeWaitlist(db: Database) {
  const { rows } = await db.execute(sql`select vista_private.distribute_waitlist() as result`);
  return z.number().int().parse(rows[0]?.result);
}
