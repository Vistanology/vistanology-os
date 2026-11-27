import { sql } from 'drizzle-orm';
import {
  check, foreignKey, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth-schema.js';

export * from './auth-schema.js';

const time = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid().defaultRandom().primaryKey();

export const organizationStatus = pgEnum('organization_status', ['active', 'suspended', 'closed']);
export const membershipStatus = pgEnum('membership_status', ['active', 'inactive']);
export const accessStatus = pgEnum('access_status', ['active', 'suspended', 'ended']);
export const commercialCategory = pgEnum('commercial_category', [
  'autonomo', 'autonomo_plus', 'clinica_pequena', 'clinica_media', 'clinica_grande',
]);

export const organizations = pgTable('organization', {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  category: commercialCategory().notNull(),
  status: organizationStatus().notNull().default('active'),
  timeZone: text('time_zone').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
});

const organizationId = () => uuid('organization_id').notNull().references(() => organizations.id);

export const memberships = pgTable('membership', {
  id: id(),
  organizationId: organizationId(),
  userId: uuid('user_id').notNull().references(() => user.id),
  status: membershipStatus().notNull().default('active'),
  createdAt: time('created_at').notNull().defaultNow(),
}, (t) => [unique().on(t.organizationId, t.id), unique().on(t.userId, t.organizationId), unique().on(t.organizationId, t.id, t.userId)]);

export const roles = pgTable('organization_role', {
  id: id(),
  organizationId: organizationId(),
  code: text().notNull(),
  name: text().notNull(),
}, (t) => [unique().on(t.organizationId, t.id), unique().on(t.organizationId, t.code)]);

export const permissions = pgTable('permission', {
  code: text().primaryKey(),
  description: text().notNull(),
});

export const membershipRoles = pgTable('membership_role', {
  organizationId: organizationId(),
  membershipId: uuid('membership_id').notNull(),
  roleId: uuid('role_id').notNull(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.membershipId, t.roleId] }),
  foreignKey({ columns: [t.organizationId, t.membershipId], foreignColumns: [memberships.organizationId, memberships.id], name: 'membership_role_membership_fk' }),
  foreignKey({ columns: [t.organizationId, t.roleId], foreignColumns: [roles.organizationId, roles.id], name: 'membership_role_role_fk' }),
]);

export const rolePermissions = pgTable('role_permission', {
  organizationId: organizationId(),
  roleId: uuid('role_id').notNull(),
  permission: text().notNull().references(() => permissions.code),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.roleId, t.permission] }),
  foreignKey({ columns: [t.organizationId, t.roleId], foreignColumns: [roles.organizationId, roles.id], name: 'role_permission_role_fk' }),
]);

export const products = pgTable('product', {
  code: text().primaryKey(),
  name: text().notNull(),
});

export const contracts = pgTable('commercial_contract', {
  id: id(),
  organizationId: organizationId(),
  product: text().notNull().references(() => products.code),
  status: accessStatus().notNull(),
  startsAt: time('starts_at').notNull(),
  endsAt: time('ends_at'),
}, (t) => [
  unique().on(t.organizationId, t.product, t.id),
  check('contract_period', sql`${t.endsAt} IS NULL OR ${t.endsAt} > ${t.startsAt}`),
]);

export const entitlements = pgTable('product_entitlement', {
  organizationId: organizationId(),
  product: text().notNull(),
  contractId: uuid('contract_id').notNull(),
  status: accessStatus().notNull(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.product] }),
  foreignKey({
    columns: [t.organizationId, t.product, t.contractId],
    foreignColumns: [contracts.organizationId, contracts.product, contracts.id],
    name: 'entitlement_contract_fk',
  }),
]);

export const platformGrants = pgTable('platform_grant', {
  userId: uuid('user_id').notNull().references(() => user.id),
  permission: text().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.permission] })]);

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id').primaryKey().references(() => user.id),
  timeZone: text('time_zone').notNull(),
});

export const invitations = pgTable('organization_invitation', {
  id: id(),
  organizationId: organizationId(),
  email: text().notNull(),
  roleId: uuid('role_id').notNull(),
  createdBy: uuid('created_by').notNull().references(() => user.id),
  createdAt: time('created_at').notNull().defaultNow(),
  expiresAt: time('expires_at').notNull(),
  acceptedBy: uuid('accepted_by').references(() => user.id),
  acceptedAt: time('accepted_at'),
}, (t) => [
  foreignKey({ columns: [t.organizationId, t.roleId], foreignColumns: [roles.organizationId, roles.id], name: 'invitation_role_fk' }),
  index().on(t.email, t.expiresAt),
  check('invitation_period', sql`${t.expiresAt} > ${t.createdAt}`),
  check('invitation_acceptance', sql`(${t.acceptedAt} IS NULL) = (${t.acceptedBy} IS NULL)`),
]);

export const auditEvents = pgTable('audit_event', {
  id: id(),
  organizationId: organizationId(),
  actorId: uuid('actor_id').references(() => user.id),
  actorKind: text('actor_kind', { enum: ['account', 'public', 'system'] }).notNull().default('account'),
  action: text().notNull(),
  resourceId: uuid('resource_id').notNull(),
  correlationId: uuid('correlation_id').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
}, (t) => [
  index().on(t.organizationId, t.createdAt),
  check('audit_actor_kind', sql`(${t.actorKind} = 'account' AND ${t.actorId} IS NOT NULL)
    OR (${t.actorKind} IN ('public', 'system') AND ${t.actorId} IS NULL)`),
]);

export const outbox = pgTable('outbox_event', {
  id: id(),
  organizationId: organizationId(),
  type: text().notNull(),
  resourceId: uuid('resource_id').notNull(),
  correlationId: uuid('correlation_id').notNull(),
  occurredAt: time('occurred_at').notNull().defaultNow(),
  availableAt: time('available_at').notNull().defaultNow(),
  leaseUntil: time('lease_until'),
  leaseToken: uuid('lease_token'),
  attempts: integer().notNull().default(0),
  completedAt: time('completed_at'),
  failedAt: time('failed_at'),
  lastFailure: text('last_failure'),
}, (t) => [
  unique().on(t.organizationId, t.id),
  index().on(t.availableAt, t.id).where(sql`${t.completedAt} IS NULL AND ${t.failedAt} IS NULL`),
]);

export const processedEvents = pgTable('processed_event', {
  organizationId: organizationId(),
  eventId: uuid('event_id').notNull(),
  handledAt: time('handled_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.eventId] }),
  foreignKey({ columns: [t.organizationId, t.eventId], foreignColumns: [outbox.organizationId, outbox.id], name: 'processed_event_outbox_fk' }),
]);
