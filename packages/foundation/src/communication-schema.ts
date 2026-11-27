import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { memberships, organizations, user } from './core-schema.js';

const org = () => uuid('organization_id').notNull().references(() => organizations.id);
const stamp = (name: string) => timestamp(name, { withTimezone: true });

export const conversations = pgTable('staff_conversation', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  title: text(),
  directKey: text('direct_key'),
  createdAt: stamp('created_at').notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.id), unique().on(t.organizationId, t.directKey),
  check('conversation_variant', sql`(${t.title} IS NULL) <> (${t.directKey} IS NULL)`),
]);

export const conversationParticipants = pgTable('staff_conversation_participant', {
  organizationId: org(),
  conversationId: uuid('conversation_id').notNull(),
  userId: uuid('user_id').notNull().references(() => user.id),
  seenThrough: integer('seen_through').notNull().default(0),
}, (t) => [
  primaryKey({ name: 'chat_participant_pk', columns: [t.organizationId, t.conversationId, t.userId] }),
  foreignKey({ name: 'chat_participant_thread_fk', columns: [t.organizationId, t.conversationId], foreignColumns: [conversations.organizationId, conversations.id] }),
  foreignKey({ name: 'chat_participant_membership_fk', columns: [t.userId, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId] }),
  index().on(t.organizationId, t.userId),
]);

export const conversationMessages = pgTable('staff_conversation_message', {
  id: uuid().defaultRandom().primaryKey(),
  sequence: integer().generatedAlwaysAsIdentity().notNull(),
  organizationId: org(),
  conversationId: uuid('conversation_id').notNull(),
  senderId: uuid('sender_id').notNull(),
  message: text().notNull(),
  creationKey: uuid('creation_key').notNull(),
  createdAt: stamp('created_at').notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.conversationId, t.creationKey),
  index().on(t.organizationId, t.conversationId, t.sequence),
  foreignKey({ name: 'chat_message_participant_fk', columns: [t.organizationId, t.conversationId, t.senderId],
    foreignColumns: [conversationParticipants.organizationId, conversationParticipants.conversationId, conversationParticipants.userId] }),
  check('conversation_message_size', sql`length(btrim(${t.message})) BETWEEN 1 AND 2000`),
]);

export const noticePreferences = pgTable('staff_notice_preference', {
  organizationId: org(),
  userId: uuid('user_id').notNull().references(() => user.id),
  category: text().notNull(),
  toast: boolean().notNull().default(true),
}, (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.category] })]);

export const staffNotices = pgTable('staff_notice', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  userId: uuid('user_id').notNull().references(() => user.id),
  category: text().notNull(),
  event: text().notNull(),
  resourceId: uuid('resource_id').notNull(),
  sourceId: uuid('source_id').notNull(),
  createdAt: stamp('created_at').notNull().defaultNow(),
  readAt: stamp('read_at'),
}, (t) => [
  unique().on(t.organizationId, t.userId, t.event, t.sourceId),
  index().on(t.organizationId, t.userId, t.createdAt),
]);

export type MonthlyMetrics = {
  booked: number; completed: number; cancelled: number; absent: number; newPatients: number; returns: number;
  direct: number; insurance: number; bookedMinutes: number; billedCents: number; receivedCents: number;
  pendingCents: number; unbilledInsuranceCents: number;
  professionals: { name: string; booked: number; completed: number; bookedMinutes: number }[];
};

export const monthlyReports = pgTable('monthly_report', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  period: date().notNull(),
  revision: integer().notNull(),
  timeZone: text('time_zone').notNull(),
  metrics: jsonb().$type<MonthlyMetrics>().notNull(),
  reason: text(),
  createdAt: stamp('created_at').notNull().defaultNow(),
  createdBy: uuid('created_by').references(() => user.id),
}, (t) => [
  unique().on(t.organizationId, t.period, t.revision),
  check('report_month_and_revision', sql`extract(day from ${t.period}) = 1 AND ${t.revision} > 0`),
]);
