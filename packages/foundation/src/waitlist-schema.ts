import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './core-schema.js';
import { appointments } from './health-schema.js';
import { professionalProfiles } from './clinic-schema.js';

const org = () => uuid('organization_id').notNull().references(() => organizations.id);
const stamp = (name: string) => timestamp(name, { withTimezone: true });

export const waitlistSettings = pgTable('waitlist_settings', {
  organizationId: org().primaryKey(),
  active: boolean().notNull().default(false),
  strategy: text({ enum: ['chronological', 'simultaneous'] }).notNull().default('chronological'),
  responseMinutes: integer('response_minutes').notNull().default(30),
  minimumNoticeMinutes: integer('minimum_notice_minutes').notNull().default(120),
}, (t) => [
  check('waitlist_strategy', sql`${t.strategy} IN ('chronological', 'simultaneous')`),
  check('waitlist_limits', sql`${t.responseMinutes} BETWEEN 5 AND 1440 AND ${t.minimumNoticeMinutes} BETWEEN 1 AND 43200`),
]);

export const waitlistEntries = pgTable('waitlist_entry', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  appointmentId: uuid('appointment_id').notNull(),
  desiredStart: stamp('desired_start').notNull(),
  status: text({ enum: ['waiting', 'accepted', 'cancelled'] }).notNull().default('waiting'),
  createdAt: stamp('created_at').notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.id),
  uniqueIndex().on(t.organizationId, t.appointmentId).where(sql`${t.status} = 'waiting'`),
  index().on(t.organizationId, t.desiredStart, t.createdAt).where(sql`${t.status} = 'waiting'`),
  foreignKey({ columns: [t.organizationId, t.appointmentId],
    foreignColumns: [appointments.organizationId, appointments.id], name: 'waitlist_entry_appointment_fk' }),
  check('waitlist_entry_status', sql`${t.status} IN ('waiting', 'accepted', 'cancelled')`),
]);

export const waitlistOpportunities = pgTable('waitlist_opportunity', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  professionalId: uuid('professional_id').notNull(),
  startsAt: stamp('starts_at').notNull(),
  nextRunAt: stamp('next_run_at').notNull().defaultNow(),
  status: text({ enum: ['open', 'won', 'closed'] }).notNull().default('open'),
}, (t) => [
  unique().on(t.organizationId, t.id),
  uniqueIndex().on(t.organizationId, t.professionalId, t.startsAt).where(sql`${t.status} = 'open'`),
  index().on(t.nextRunAt, t.id).where(sql`${t.status} = 'open'`),
  foreignKey({ columns: [t.organizationId, t.professionalId],
    foreignColumns: [professionalProfiles.organizationId, professionalProfiles.membershipId], name: 'waitlist_opportunity_professional_fk' }),
  check('waitlist_opportunity_status', sql`${t.status} IN ('open', 'won', 'closed')`),
]);

export const waitlistOffers = pgTable('waitlist_offer', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  opportunityId: uuid('opportunity_id').notNull(),
  entryId: uuid('entry_id').notNull(),
  status: text({ enum: ['pending', 'accepted', 'expired', 'closed'] }).notNull().default('pending'),
  expiresAt: stamp('expires_at').notNull(),
  createdAt: stamp('created_at').notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.opportunityId, t.entryId),
  uniqueIndex().on(t.organizationId, t.opportunityId).where(sql`${t.status} = 'accepted'`),
  foreignKey({ columns: [t.organizationId, t.opportunityId], foreignColumns: [waitlistOpportunities.organizationId, waitlistOpportunities.id], name: 'waitlist_offer_opportunity_fk' }),
  foreignKey({ columns: [t.organizationId, t.entryId], foreignColumns: [waitlistEntries.organizationId, waitlistEntries.id], name: 'waitlist_offer_entry_fk' }),
  check('waitlist_offer_status', sql`${t.status} IN ('pending', 'accepted', 'expired', 'closed') AND ${t.expiresAt} > ${t.createdAt}`),
]);
