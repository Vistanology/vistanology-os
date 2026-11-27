import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database } from './database.js';
import { availabilityRequests, user } from './schema.js';

const reason = z.string().trim().min(2).max(240);
const isoDay = z.iso.date();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const availabilityChangeInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('duration'), reason, serviceId: z.uuid(), minutes: z.number().int().min(5).max(480) }),
  z.strictObject({ kind: z.literal('absence'), reason, day: isoDay, through: isoDay }).refine(({ day, through }) =>
    through >= day && Date.parse(through) - Date.parse(day) <= 30 * 86400000),
  z.strictObject({ kind: z.literal('break'), reason, day: isoDay.nullable(), weekday: z.number().int().min(1).max(7).nullable(),
    beginsAt: time, endsAt: time }).refine((value) => (value.day === null) !== (value.weekday === null) && value.beginsAt < value.endsAt),
]);

export function readAvailabilityRequests(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx, _org, grants) => {
    const canReview = grants.has(organizationPermissions.scheduleReview);
    const canRequest = grants.has(organizationPermissions.scheduleRequest);
    if (!canReview && !canRequest) throw new AccessError('missing-permission');
    const { rows: services } = await tx.execute<{ id: string; name: string; minutes: number }>(sql`
      select * from vista_private.professional_service_options(${organization})`);
    const entries = await tx.select({
      id: availabilityRequests.id, kind: availabilityRequests.kind, reason: availabilityRequests.reason,
      status: availabilityRequests.status, previousMinutes: availabilityRequests.previousMinutes, proposed: availabilityRequests.payload,
      requester: user.name, createdAt: availabilityRequests.createdAt,
    }).from(availabilityRequests).innerJoin(user, eq(user.id, availabilityRequests.requestedBy))
      .where(eq(availabilityRequests.organizationId, organization)).orderBy(desc(availabilityRequests.createdAt)).limit(100);
    return { entries, canReview, services };
  });
}

export function submitAvailabilityChange(db: Database, actor: string, organization: string,
  input: z.infer<typeof availabilityChangeInput>, correlation: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.scheduleRequest, async (tx) => {
    const { rows: [record] } = await tx.execute<{ id: string | null }>(sql`
      select vista_private.submit_availability_request(${organization},${JSON.stringify(input)},${correlation}) as id`);
    if (!record?.id) throw new ClinicConflict('Confira a política de horários, a existência de uma proposta e os agendamentos do período.');
    return { id: record.id };
  });
}

export function decideAvailabilityChange(db: Database, actor: string, organization: string, id: string,
  decision: 'approved' | 'rejected', correlation: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.scheduleReview, async (tx) => {
    const { rows: [record] } = await tx.execute<{ saved: boolean }>(sql`
      select vista_private.decide_availability_request(${organization},${id},${decision},${correlation}) as saved`);
    if (!record?.saved) throw new ClinicConflict('A proposta mudou de estado, o profissional está indisponível ou há atendimentos no período.');
    return { saved: true };
  });
}
