import { createHash, createHmac, randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { lockAgenda, moveInput } from './agenda.js';
import { ClinicConflict } from './clinic.js';
import type { Database, DatabaseCommands } from './database.js';
import { publicBookingInput, publicToken } from './public-booking.js';
import { auditEvents, services } from './schema.js';
import { schedulingPolicy } from './scheduling-policy.js';

export const schedulingHoldInput = publicBookingInput.omit({ creationKey: true, insurancePlanId: true });
export const schedulingHoldMove = moveInput.extend({ token: publicToken });
export const schedulingPolicyInput = z.strictObject({ policy: schedulingPolicy.nullable() });

const utcSnapshot = z.object({
  id: z.uuid(), status: z.enum(['pending', 'confirmed', 'expired', 'cancelled']),
  reason: z.literal('payment_hold'), startsAt: z.coerce.date(), endsAt: z.coerce.date(), holdExpiresAt: z.coerce.date(),
  timeZone: z.string(), priceCents: z.number().int().nullable(), depositCents: z.number().int().positive(),
  policyVersion: z.number().int().positive(), currency: z.literal('BRL'),
});

type HoldCaller = {
  channel: 'web' | 'whatsapp';
  session: string;
  network: string;
};

export function holdTokenHash(token: string) {
  return createHash('sha256').update('vistanology-hold/manage/v1\0').update(token).digest('hex');
}

export function schedulingSessionHash(session: string) {
  return createHash('sha256').update('vistanology-hold/session/v1\0').update(session).digest('hex');
}

export async function newSchedulingSession(db: DatabaseCommands, channel: HoldCaller['channel']) {
  const session = randomBytes(32).toString('base64url');
  await db.execute(sql`select vista_private.create_scheduling_session(${schedulingSessionHash(session)}, ${channel})`);
  return session;
}

export async function expireSchedulingSessions(db: Database) {
  await db.execute(sql`select vista_private.expire_scheduling_sessions()`);
}

export async function schedulingHold(db: DatabaseCommands, token: string) {
  const { rows: [row] } = await db.execute(sql`select vista_private.scheduling_hold_view(${holdTokenHash(token)}) as reservation`);
  if (!row?.reservation) throw new AccessError('unavailable');
  return utcSnapshot.parse(row.reservation);
}

export async function createSchedulingHold(
  db: DatabaseCommands, slug: string, input: z.infer<typeof schedulingHoldInput>, key: string, caller: HoldCaller,
  serverSecret: string, correlation: string,
) {
  const session = publicToken.parse(caller.session);
  const sessionHash = schedulingSessionHash(session);
  const operationHash = createHmac('sha256', session).update(JSON.stringify(['hold/operation/v1', slug, key])).digest('hex');
  const operationId = [operationHash.slice(0, 8), operationHash.slice(8, 12), '8' + operationHash.slice(13, 16),
    '8' + operationHash.slice(17, 20), operationHash.slice(20, 32)].join('-');
  const startsAt = new Date(input.startsAt).toISOString();
  const requestHash = createHmac('sha256', session).update(JSON.stringify([
    'hold/intent/v1', caller.channel, input.serviceId.toLowerCase(), input.professionalId.toLowerCase(), input.day,
    startsAt, input.name, input.phone, input.email ?? null,
  ])).digest('hex');
  const token = createHmac('sha256', session).update(JSON.stringify(['hold/capability/v1', operationId])).digest('base64url');
  const networkHash = createHmac('sha256', serverSecret).update('vistanology-hold/network/v1\0').update(caller.network).digest('hex');

  const { rows: [row] } = await db.execute(sql`select vista_private.book_scheduling_hold(
    ${slug}, ${input.professionalId}, ${input.serviceId}, ${input.day}, ${startsAt}, ${input.name}, ${input.phone}, ${input.email},
    ${operationId}, ${holdTokenHash(token)}, ${correlation}, ${caller.channel}, ${sessionHash}, ${networkHash}, ${requestHash}
  ) as result`);
  if (!row?.result) throw new ClinicConflict('Este horário está indisponível. Consulte a agenda novamente.', 'slot_unavailable');
  const { replayed } = z.object({ replayed: z.boolean() }).parse(row.result);
  return { replayed, reservation: { ...await schedulingHold(db, token), manageToken: token } };
}

export async function changeSchedulingHold(
  db: DatabaseCommands, token: string, correlation: string, appointment?: z.infer<typeof moveInput>,
) {
  const { rows: [row] } = await db.execute(sql`select vista_private.change_scheduling_hold(
    ${holdTokenHash(token)}, ${correlation}, ${appointment?.day ?? null}, ${appointment?.startsAt ?? null}
  ) as changed`);
  if (row?.changed !== true) throw new ClinicConflict(
    'Esta reserva não está disponível para alteração. Consulte a agenda novamente.', 'hold_change_unavailable',
  );
  return schedulingHold(db, token);
}

export async function expireSchedulingHolds(db: Database) {
  const { rows: [row] } = await db.execute(sql`select vista_private.expire_scheduling_holds() as expired`);
  return z.number().int().nonnegative().parse(row?.expired);
}

export function readSchedulingPolicy(db: Database, actorId: string, organizationId: string, serviceId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    const [item] = await tx.select({ policy: services.schedulingPolicy, version: services.schedulingPolicyVersion })
      .from(services).where(and(eq(services.organizationId, organizationId), eq(services.id, serviceId)));
    if (!item) throw new AccessError('unavailable');
    return item;
  });
}

export function saveSchedulingPolicy(
  db: Database, actorId: string, organizationId: string, serviceId: string,
  policy: z.infer<typeof schedulingPolicy> | null, correlation: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await lockAgenda(tx, organizationId);
    const where = and(eq(services.organizationId, organizationId), eq(services.id, serviceId));
    const [item] = await tx.update(services).set({ schedulingPolicy: policy })
      .where(and(where, sql`${services.schedulingPolicy} IS DISTINCT FROM ${policy === null ? null : JSON.stringify(policy)}::jsonb`))
      .returning({ policy: services.schedulingPolicy, version: services.schedulingPolicyVersion });
    if (item) {
      await tx.insert(auditEvents).values({
        organizationId, actorId, action: 'clinic.service.scheduling_policy_saved', resourceId: serviceId, correlationId: correlation,
      });
      return item;
    }
    const [current] = await tx.select({ policy: services.schedulingPolicy, version: services.schedulingPolicyVersion })
      .from(services).where(where);
    if (!current) throw new AccessError('unavailable');
    return current;
  });
}
