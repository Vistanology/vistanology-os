import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { contracts, organizations, products, user } from './core-schema.js';

const org = () => uuid('organization_id').notNull().references(() => organizations.id);
const product = () => text().notNull().references(() => products.code);
const stamp = (name: string) => timestamp(name, { withTimezone: true });
export const commercialFeatures = ['public-booking', 'waiting-list', 'staff-chat'] as const;

export const commercialTerms = pgTable('commercial_terms', {
  organizationId: org(),
  product: product(),
  contractId: uuid('contract_id').notNull(),
  implementationCents: integer('implementation_cents').notNull(),
  monthlyCents: integer('monthly_cents').notNull(),
  discountCents: integer('discount_cents').notNull(),
  notes: text(),
  updatedAt: stamp('updated_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.product, t.contractId] }),
  foreignKey({ name: 'terms_contract_fk', columns: [t.organizationId, t.product, t.contractId],
    foreignColumns: [contracts.organizationId, contracts.product, contracts.id] }),
  check('valid_contract_prices', sql`${t.implementationCents} >= 0 AND ${t.monthlyCents} >= 0 AND ${t.discountCents} BETWEEN 0 AND ${t.monthlyCents}`),
]);

export const subscriptionPayments = pgTable('subscription_payment', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  product: product(),
  contractId: uuid('contract_id').notNull(),
  amountCents: integer('amount_cents').notNull(),
  kind: text({ enum: ['setup', 'monthly', 'extra'] }).notNull(),
  effectiveDate: date('effective_date').notNull(),
  reference: text(),
  actorId: uuid('actor_id').notNull().references(() => user.id),
  creationKey: uuid('creation_key').notNull(),
  recordedAt: stamp('recorded_at').notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.creationKey),
  foreignKey({ name: 'subscription_contract_fk', columns: [t.organizationId, t.product, t.contractId],
    foreignColumns: [contracts.organizationId, contracts.product, contracts.id] }),
  check('subscription_amount_and_type', sql`${t.amountCents} > 0 AND ${t.kind} IN ('setup','monthly','extra')`),
]);

export const commercialLimits = pgTable('commercial_limit', {
  organizationId: org().primaryKey(),
  users: integer('max_users'),
  professionals: integer('max_professionals'),
}, (t) => [check('commercial_limit_range', sql`(${t.users} IS NULL OR ${t.users} >= 1)
  AND (${t.professionals} IS NULL OR ${t.professionals} >= 1)
  AND (${t.users} IS NULL OR ${t.professionals} IS NULL OR ${t.professionals} <= ${t.users})`)]);

export const featureFlags = pgTable('commercial_feature', {
  organizationId: org(),
  name: text({ enum: commercialFeatures }).notNull(),
  enabled: boolean().notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.name] }),
  check('known_commercial_feature', sql`${t.name} IN ('public-booking','waiting-list','staff-chat')`)]);

export const supportTickets = pgTable('commercial_support_ticket', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  title: text().notNull(),
  status: text({ enum: ['open', 'resolved'] }).notNull().default('open'),
  createdBy: uuid('created_by').notNull().references(() => user.id),
  createdAt: stamp('created_at').notNull().defaultNow(),
  resolvedAt: stamp('resolved_at'),
}, (t) => [check('support_ticket_status', sql`(${t.status} = 'open' AND ${t.resolvedAt} IS NULL)
  OR (${t.status} = 'resolved' AND ${t.resolvedAt} IS NOT NULL)`)]);

export const platformAudit = pgTable('commercial_audit', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  actorId: uuid('actor_id').notNull().references(() => user.id),
  action: text().notNull(),
  details: jsonb().$type<Record<string, unknown>>().notNull(),
  correlationId: uuid('correlation_id').notNull(),
  createdAt: stamp('created_at').notNull().defaultNow(),
});
