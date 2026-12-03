import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, setActor, withOrganization } from './access.js';
import type { Database } from './database.js';
import { auditEvents, invitations, outbox, roles } from './schema.js';

export const invitationIssued = 'organization.invited';
export const invitationAccepted = 'organization.invite-accepted';
export const invitationRole = z.string().regex(/^(?:professional|reception|administrator|manager|finance|assistant|custom_[0-9a-f-]{36})$/);

const pending = z.object({
  id: z.uuid(),
  organization_name: z.string(),
  role_name: z.string(),
  expires_at: z.coerce.date(),
});

export function listInvitations(db: Database, actorId: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actorId);
    const result = await tx.execute(sql`select * from vista_private.pending_invitations()`);
    return pending.array().parse(result.rows).map((item) => ({
      id: item.id, organization: item.organization_name, role: item.role_name, expiresAt: item.expires_at,
    }));
  });
}

export function listInvitationHistory(db: Database, actorId: string) {
  return db.transaction(async tx => {
    await setActor(tx, actorId);
    const { rows } = await tx.execute(sql`select * from vista_private.personal_invitation_history()`);
    return z.object({ id: z.uuid(), organization_name: z.string(), role_name: z.string(),
      status: z.enum(['accepted', 'expired']), occurred_at: z.coerce.date() }).array().parse(rows).map(item => ({
      id: item.id, organization: item.organization_name, role: item.role_name,
      status: item.status, occurredAt: item.occurred_at,
    }));
  });
}

export function issueInvitation(
  db: Database, actorId: string, organizationId: string,
  request: { email: string; role: z.infer<typeof invitationRole> }, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.invite, async (tx) => {
    const email = request.email.toLowerCase();
    const [role] = await tx.select({ id: roles.id }).from(roles).where(and(
      eq(roles.organizationId, organizationId), eq(roles.code, request.role),
    ));
    if (!role) throw new AccessError('unavailable');
    const { rows: [policy] } = await tx.execute<{ allowed: boolean }>(sql`select vista_private.staff_inviter(${organizationId},${actorId},${request.role}) as allowed`);
    if (!policy?.allowed) throw new AccessError('missing-permission');

    const identity = [organizationId, actorId, email, role.id].join(':');
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${identity}, 0))`);
    const [existing] = await tx.select({ id: invitations.id, expiresAt: invitations.expiresAt }).from(invitations)
      .where(and(
        eq(invitations.organizationId, organizationId), eq(invitations.email, email),
        eq(invitations.roleId, role.id), eq(invitations.createdBy, actorId),
        isNull(invitations.acceptedAt), gt(invitations.expiresAt, sql`statement_timestamp()`),
      )).limit(1);
    if (existing) return existing;

    const [created] = await tx.insert(invitations).values({
      organizationId, email, roleId: role.id, createdBy: actorId,
      expiresAt: sql`statement_timestamp() + interval '7 days'`,
    }).returning({ id: invitations.id, expiresAt: invitations.expiresAt });
    if (!created) throw new Error('O convite não foi gravado.');
    await tx.insert(auditEvents).values({
      organizationId, actorId, action: invitationIssued, resourceId: created.id, correlationId,
    });
    await tx.insert(outbox).values({
      organizationId, type: invitationIssued, resourceId: created.id, correlationId,
    });
    return created;
  });
}

export function acceptInvitation(db: Database, actorId: string, invitationId: string, correlationId: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actorId);
    const { rows } = await tx.execute(sql`select vista_private.accept_invitation(${invitationId}, ${correlationId}) as id`);
    const organizationId = z.uuid().safeParse(rows[0]?.id);
    if (!organizationId.success) throw new AccessError('unavailable');
    return { organizationId: organizationId.data };
  });
}
