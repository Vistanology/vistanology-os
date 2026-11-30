import { and, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { auditEvents, clinicSettings, contracts, entitlements, memberships, membershipRoles, organizations, outbox, rolePermissions, roles } from './schema.js';
import type { Database, Transaction } from './database.js';

export const vistaSaude = 'vista-saude';
export const organizationPermissions = {
  view: 'organization.view',
  rename: 'organization.rename',
  invite: 'organization.invite',
  configureClinic: 'clinic.configure',
  viewProfessionals: 'clinic.professionals.view',
  scheduleRequest: 'clinic.schedule.request',
  scheduleReview: 'clinic.schedule.review',
  patientRead: 'patient.read',
  patientWrite: 'patient.write',
  patientImport: 'patient.import',
  agendaManage: 'appointment.manage',
  receptionView: 'reception.view',
  receptionCheckIn: 'reception.check_in',
  encounterOwn: 'encounter.own',
  chatUse: 'chat.use',
  teamManage: 'team.manage',
  reportRead: 'report.read',
  reportRebuild: 'report.rebuild',
  auditRead: 'audit.read',
  financeRead: 'finance.read',
  financeReceive: 'finance.receive',
  financeAdjust: 'finance.adjust',
} as const;
export const renamedEvent = 'organization.renamed';

type Permission = typeof organizationPermissions[keyof typeof organizationPermissions];

export class AccessError extends Error {
  constructor(public readonly reason: 'unavailable' | 'missing-permission') {
    super(reason);
  }
}

export async function setActor(tx: Transaction, actorId: string) {
  await tx.execute(sql`select set_config('vista.actor_id', ${actorId}, true)`);
}

export async function setOrganization(tx: Transaction, organizationId: string) {
  await tx.execute(sql`select set_config('vista.organization_id', ${organizationId}, true)`);
}

async function rights(tx: Transaction, organizationId: string) {
  const now = sql`statement_timestamp()`;
  return tx
    .select({ product: entitlements.product })
    .from(entitlements)
    .innerJoin(contracts, and(
      eq(contracts.id, entitlements.contractId),
      eq(contracts.organizationId, entitlements.organizationId),
      eq(contracts.product, entitlements.product),
    ))
    .where(and(
      eq(entitlements.organizationId, organizationId),
      eq(entitlements.status, 'active'),
      eq(contracts.status, 'active'),
      lte(contracts.startsAt, now),
      or(isNull(contracts.endsAt), gt(contracts.endsAt, now)),
    ));
}

const organizationSummary = {
  id: organizations.id,
  name: organizations.name,
  slug: organizations.slug,
  status: organizations.status,
  category: organizations.category,
  timeZone: organizations.timeZone,
};

export function listOrganizations(db: Database, actorId: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actorId);
    const rows = await tx.select(organizationSummary).from(organizations)
      .innerJoin(memberships, and(eq(memberships.organizationId, organizations.id), eq(memberships.userId, actorId), eq(memberships.status, 'active')))
      .orderBy(organizations.name, organizations.id);
    const entries = [];
    for (const row of rows) {
      await setOrganization(tx, row.id);
      const access = row.status === 'active' ? await rights(tx, row.id) : [];
      const { rows: [commercial] } = await tx.execute<{ allowed: boolean }>(sql`
        select vista_private.clinic_can_manage_commercial(${row.id}) as allowed`);
      const assigned = await tx.selectDistinct({ name: roles.name }).from(memberships)
        .innerJoin(membershipRoles, and(eq(membershipRoles.organizationId, memberships.organizationId), eq(membershipRoles.membershipId, memberships.id)))
        .innerJoin(roles, and(eq(roles.organizationId, membershipRoles.organizationId), eq(roles.id, membershipRoles.roleId)))
        .where(and(eq(memberships.organizationId, row.id), eq(memberships.userId, actorId)));
      const [identity] = await tx.select({ logoImage: clinicSettings.logoImage }).from(clinicSettings).where(eq(clinicSettings.organizationId, row.id));
      entries.push({ ...row, logoImage: identity?.logoImage ?? null, roles: assigned.map((entry) => entry.name), products: access.map((entry) => entry.product), canManageSubscription: commercial?.allowed ?? false });
    }
    return entries;
  });
}

export async function withOrganization<T>(
  db: Database,
  actorId: string,
  organizationId: string,
  permission: Permission,
  operation: (tx: Transaction, organization: typeof organizations.$inferSelect, grants: ReadonlySet<string>) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await setActor(tx, actorId);
    await setOrganization(tx, organizationId);

    const [organization] = await tx.select().from(organizations).where(eq(organizations.id, organizationId));
    if (!organization || organization.status !== 'active') throw new AccessError('unavailable');

    const authorized = await tx.selectDistinct({ permission: rolePermissions.permission }).from(memberships)
      .innerJoin(membershipRoles, and(
        eq(membershipRoles.membershipId, memberships.id),
        eq(membershipRoles.organizationId, memberships.organizationId),
      ))
      .innerJoin(rolePermissions, and(
        eq(rolePermissions.roleId, membershipRoles.roleId),
        eq(rolePermissions.organizationId, membershipRoles.organizationId),
      ))
      .where(and(
        eq(memberships.userId, actorId),
        eq(memberships.organizationId, organizationId),
      ));
    const access = await rights(tx, organizationId);
    if (!access.some((right) => right.product === vistaSaude)) throw new AccessError('unavailable');
    const grants = new Set(authorized.map((row) => row.permission));
    if (!grants.has(permission)) throw new AccessError('missing-permission');
    if (permission === organizationPermissions.chatUse) {
      const { rows: [feature] } = await tx.execute<{ enabled: boolean }>(sql`
        select vista_private.feature_enabled(${organizationId}, 'staff-chat') as enabled`);
      if (!feature?.enabled) throw new AccessError('missing-permission');
    }
    return operation(tx, organization, grants);
  });
}

export function readOrganization(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.view, async (_tx, organization, grants) => ({
    ...organization, canInvite: grants.has(organizationPermissions.invite),
  }));
}

export function renameOrganization(
  db: Database, actorId: string, organizationId: string, name: string, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.rename, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId},0))`);
    const [updated] = await tx.update(organizations).set({ name })
      .where(and(eq(organizations.id, organizationId), sql`${organizations.name} IS DISTINCT FROM ${name}`))
      .returning(organizationSummary);
    if (!updated) {
      const [current] = await tx.select(organizationSummary).from(organizations).where(eq(organizations.id, organizationId));
      if (!current || current.name !== name) throw new AccessError('unavailable');
      return current;
    }

    await tx.insert(auditEvents).values({
      organizationId, actorId, action: renamedEvent, resourceId: organizationId, correlationId,
    });
    await tx.insert(outbox).values({
      organizationId, type: renamedEvent, resourceId: organizationId, correlationId,
    });
    return updated;
  });
}
