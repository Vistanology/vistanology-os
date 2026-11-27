import { sql } from 'drizzle-orm';
import {
  boolean, check, foreignKey, integer, pgEnum, pgTable, primaryKey, text, time, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { memberships, organizations, user } from './core-schema.js';

const organizationId = () => uuid('organization_id').notNull().references(() => organizations.id);

export const clinicSettings = pgTable('clinic_settings', {
  organizationId: organizationId().primaryKey(),
  step: integer().notNull().default(1),
  contactEmail: text('contact_email'),
  contactPhone: text('contact_phone'),
  address: text(),
  ownerPractices: boolean('owner_practices').notNull().default(false),
  careMode: text('care_mode', { enum: ['particular', 'insurance', 'both'] }).notNull().default('particular'),
  approval: text({ enum: ['manual', 'automatic'] }).notNull().default('manual'),
  scheduleChanges: text('schedule_changes', { enum: ['review', 'immediate', 'blocked'] }).notNull().default('review'),
  opensAt: time('opens_at').notNull().default('08:00'),
  closesAt: time('closes_at').notNull().default('17:00'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (t) => [
  check('clinic_setup_step', sql`${t.step} between 1 and 7 AND ((${t.step} = 7) = (${t.completedAt} IS NOT NULL))`),
  check('clinic_settings_care_mode', sql`${t.careMode} IN ('particular', 'insurance', 'both')`),
  check('clinic_settings_approval', sql`${t.approval} IN ('manual', 'automatic')`),
  check('clinic_settings_schedule_changes', sql`${t.scheduleChanges} IN ('review', 'immediate', 'blocked')`),
  check('clinic_open_interval', sql`${t.opensAt} < ${t.closesAt}`),
]);

export const specialties = pgTable('clinic_specialty', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  name: text().notNull(),
  key: text().notNull(),
}, (t) => [unique().on(t.organizationId, t.id), unique().on(t.organizationId, t.key)]);

export const teamPlan = pgTable('clinic_team_plan', {
  organizationId: organizationId(),
  role: text({ enum: ['reception', 'professional', 'manager', 'assistant'] }).notNull(),
  positions: integer().notNull(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.role] }),
  check('team_plan_role', sql`${t.role} IN ('reception', 'professional', 'manager', 'assistant')`),
  check('team_plan_positions', sql`${t.positions} BETWEEN 0 AND 100`),
]);

export const professionalProfiles = pgTable('clinic_professional', {
  organizationId: organizationId(),
  membershipId: uuid('membership_id').notNull(),
  active: boolean().notNull().default(true),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.membershipId] }),
  foreignKey({ columns: [t.organizationId, t.membershipId], foreignColumns: [memberships.organizationId, memberships.id], name: 'clinic_professional_member_fk' }),
]);

export const services = pgTable('clinic_service', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  specialtyId: uuid('specialty_id').notNull(),
  name: text().notNull(),
  key: text().notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  priceCents: integer('price_cents'),
  active: boolean().notNull().default(true),
}, (t) => [
  unique().on(t.organizationId, t.id),
  unique().on(t.organizationId, t.specialtyId, t.key),
  foreignKey({
    columns: [t.organizationId, t.specialtyId], foreignColumns: [specialties.organizationId, specialties.id],
    name: 'clinic_service_specialty_fk',
  }),
  check('service_duration', sql`${t.durationMinutes} BETWEEN 5 AND 480`),
  check('service_price', sql`${t.priceCents} IS NULL OR ${t.priceCents} BETWEEN 0 AND 10000000`),
]);

export const professionalHours = pgTable('clinic_professional_hours', {
  organizationId: organizationId(),
  membershipId: uuid('membership_id').notNull(),
  weekday: integer().notNull(),
  opensAt: time('opens_at').notNull(),
  closesAt: time('closes_at').notNull(),
  revision: integer().notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.membershipId, t.weekday] }),
  foreignKey({
    columns: [t.organizationId, t.membershipId],
    foreignColumns: [professionalProfiles.organizationId, professionalProfiles.membershipId],
    name: 'professional_hours_member_fk',
  }),
  check('professional_hours_interval', sql`${t.weekday} BETWEEN 1 AND 7 AND ${t.opensAt} < ${t.closesAt} AND ${t.revision} > 0`),
]);

export const changeStatus = pgEnum('clinic_schedule_change_status', ['pending', 'approved', 'rejected']);

export const scheduleChanges = pgTable('clinic_schedule_change', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  membershipId: uuid('membership_id').notNull(),
  requestedBy: uuid('requested_by').notNull().references(() => user.id),
  weekday: integer().notNull(),
  previousOpensAt: time('previous_opens_at'),
  previousClosesAt: time('previous_closes_at'),
  previousRevision: integer('previous_revision').notNull().default(0),
  proposedOpensAt: time('proposed_opens_at').notNull(),
  proposedClosesAt: time('proposed_closes_at').notNull(),
  reason: text().notNull(),
  status: changeStatus().notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: uuid('decided_by').references(() => user.id),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
}, (t) => [
  foreignKey({
    columns: [t.organizationId, t.membershipId],
    foreignColumns: [professionalProfiles.organizationId, professionalProfiles.membershipId],
    name: 'schedule_change_member_fk',
  }),
  uniqueIndex().on(t.organizationId, t.membershipId, t.weekday).where(sql`${t.status} = 'pending'`),
  check('schedule_change_interval', sql`${t.weekday} BETWEEN 1 AND 7 AND ${t.proposedOpensAt} < ${t.proposedClosesAt}`),
  check('schedule_change_decision', sql`
    (${t.status} = 'pending' AND ${t.decidedBy} IS NULL AND ${t.decidedAt} IS NULL)
    OR (${t.status} <> 'pending' AND ${t.decidedBy} IS NOT NULL AND ${t.decidedAt} IS NOT NULL)
  `),
]);
