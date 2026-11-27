import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { organizations, session, user } from './core-schema.js';

const time = (name: string) => timestamp(name, { withTimezone: true });

export const pushSubscriptions = pgTable('staff_push_subscription', {
  id: uuid().defaultRandom().primaryKey(),
  endpoint: text().notNull().unique(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  userId: uuid('user_id').notNull().references(() => user.id),
  sessionId: uuid('session_id').notNull().references(() => session.id, { onDelete: 'cascade' }),
  browserKey: text('browser_key').notNull(),
  authSecret: text('auth_secret').notNull(),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (t) => [unique().on(t.organizationId, t.userId, t.id), index().on(t.organizationId, t.userId)]);

export const pushJobs = pgTable('staff_push_job', {
  id: uuid().defaultRandom().primaryKey(),
  noticeId: uuid('notice_id').notNull(),
  subscriptionId: uuid('subscription_id').notNull(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  userId: uuid('user_id').notNull().references(() => user.id),
  createdAt: time('created_at').notNull().defaultNow(),
  availableAt: time('available_at').notNull().defaultNow(),
  leaseToken: uuid('lease_token'),
  attempts: integer().notNull().default(0),
}, (t) => [
  unique().on(t.subscriptionId, t.noticeId), index().on(t.availableAt),
  foreignKey({ name: 'job_push_target_fk', columns: [t.organizationId, t.userId, t.subscriptionId],
    foreignColumns: [pushSubscriptions.organizationId, pushSubscriptions.userId, pushSubscriptions.id] }).onDelete('cascade'),
  check('push_attempts', sql`${t.attempts} BETWEEN 0 AND 4`),
]);
