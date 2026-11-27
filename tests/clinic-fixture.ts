import { randomUUID } from 'node:crypto';
import { organizationPermissions, vistaSaude } from '../packages/foundation/src/access.js';
import type { Database } from '../packages/foundation/src/database.js';
import * as schema from '../packages/foundation/src/schema.js';

export function nextWeekday(weekday: number, additionalWeeks = 0) {
  const date = new Date(Date.now() + (8 + additionalWeeks * 7) * 24 * 60 * 60 * 1000);
  date.setUTCDate(date.getUTCDate() + (weekday - date.getUTCDay() + 7) % 7);
  return date.toISOString().slice(0, 10);
}

export function createClinicFixture(db: Database, ownerId: string) {
  const slug = 'clinica-teste-' + randomUUID();
  return db.transaction(async (tx) => {
    const [organization] = await tx.insert(schema.organizations).values({
      slug, name: 'Clínica Teste ' + slug.slice(-6), category: 'clinica_pequena', timeZone: 'America/Sao_Paulo',
    }).returning();
    if (!organization) throw new Error('Fixture sem organização.');
    const organizationId = organization.id;
    const [membership] = await tx.insert(schema.memberships).values({ organizationId, userId: ownerId }).returning();
    const [role] = await tx.insert(schema.roles).values({ organizationId, code: 'owner', name: 'Proprietário' }).returning();
    const [contract] = await tx.insert(schema.contracts).values({
      organizationId, product: vistaSaude, status: 'active', startsAt: new Date('2025-01-01T00:00:00Z'),
    }).returning();
    if (!membership || !role || !contract) throw new Error('Fixture incompleta.');
    await tx.insert(schema.membershipRoles).values({ organizationId, membershipId: membership.id, roleId: role.id });
    await tx.insert(schema.rolePermissions).values(Object.values(organizationPermissions).map((permission) => ({
      organizationId, roleId: role.id, permission,
    })));
    await tx.insert(schema.entitlements).values({ organizationId, product: vistaSaude, contractId: contract.id, status: 'active' });
    return { ...organization, membershipId: membership.id };
  });
}
