import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { organizations, user } from './core-schema.js';
import { appointments } from './health-schema.js';

const org = () => uuid('organization_id').notNull().references(() => organizations.id);
const stamp = (name: string) => timestamp(name, { withTimezone: true });
export const claimStages = ['unbilled', 'sent', 'awaiting', 'denied', 'review', 'cancelled'] as const;

export const financialPolicies = pgTable('financial_policy', {
  organizationId: org().primaryKey(),
  prepaymentAllowed: boolean('prepayment_allowed').notNull().default(true),
});

export const obligations = pgTable('financial_obligation', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  appointmentId: uuid('appointment_id').notNull(),
  payer: text({ enum: ['direct', 'insurance'] }).notNull(),
  expectedCents: integer('expected_cents'),
  amountCents: integer('amount_cents'),
  dueDate: date('due_date'),
  claimStage: text('claim_stage', { enum: claimStages }),
  claimRef: text('claim_ref'),
  createdAt: stamp('created_at').notNull().defaultNow(),
  completedAt: stamp('completed_at'),
}, (t) => [
  unique().on(t.organizationId, t.id), unique().on(t.organizationId, t.appointmentId),
  foreignKey({ columns: [t.organizationId, t.appointmentId], foreignColumns: [appointments.organizationId, appointments.id], name: 'obligation_appointment_fk' }),
  check('obligation_amounts', sql`(${t.expectedCents} IS NULL OR ${t.expectedCents} BETWEEN 0 AND 10000000)
    AND (${t.amountCents} IS NULL OR ${t.amountCents} BETWEEN 0 AND 10000000)`),
  check('obligation_payer', sql`(${t.payer} = 'direct' AND ${t.claimStage} IS NULL)
    OR (${t.payer} = 'insurance' AND ${t.claimStage} IN ('unbilled', 'sent', 'awaiting', 'denied', 'review', 'cancelled'))`),
]);

export const paymentMethods = pgTable('payment_method', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  name: text().notNull(),
  key: text().notNull(),
  active: boolean().notNull().default(true),
}, (t) => [unique().on(t.organizationId, t.key)]);

export const financialEntries = pgTable('financial_entry', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  obligationId: uuid('obligation_id').notNull(),
  actorId: uuid('actor_id').notNull().references(() => user.id),
  type: text({ enum: ['receipt', 'refund'] }).notNull(),
  receiptId: uuid('receipt_id'),
  amountCents: integer('amount_cents').notNull(),
  method: text().notNull(),
  effectiveDate: date('effective_date').notNull(),
  reason: text(),
  creationKey: uuid('creation_key').notNull(),
  recordedAt: stamp('recorded_at').notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.obligationId, t.id), unique().on(t.organizationId, t.creationKey),
  index().on(t.organizationId, t.effectiveDate),
  foreignKey({ columns: [t.organizationId, t.obligationId], foreignColumns: [obligations.organizationId, obligations.id], name: 'entry_obligation_fk' }),
  foreignKey({ columns: [t.organizationId, t.obligationId, t.receiptId],
    foreignColumns: [t.organizationId, t.obligationId, t.id], name: 'entry_source_receipt_fk' }),
  check('financial_entry_kind', sql`${t.amountCents} BETWEEN 1 AND 10000000 AND (
    (${t.type} = 'receipt' AND ${t.receiptId} IS NULL) OR (${t.type} = 'refund' AND ${t.receiptId} IS NOT NULL AND ${t.reason} IS NOT NULL)
  )`),
]);

export const financialAdjustments = pgTable('financial_adjustment', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  obligationId: uuid('obligation_id').notNull(),
  actorId: uuid('actor_id').notNull().references(() => user.id),
  previousAmountCents: integer('previous_amount_cents'),
  amountCents: integer('amount_cents'),
  previousStage: text('previous_stage'),
  stage: text(),
  reference: text(),
  reason: text().notNull(),
  recordedAt: stamp('recorded_at').notNull().defaultNow(),
}, (t) => [
  index().on(t.organizationId, t.obligationId, t.recordedAt),
  foreignKey({ columns: [t.organizationId, t.obligationId], foreignColumns: [obligations.organizationId, obligations.id], name: 'adjustment_obligation_fk' }),
]);
