import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { memberships, organizations, outbox, user } from './core-schema.js';
import { professionalProfiles, services } from './clinic-schema.js';

const organizationId = () => uuid('organization_id').notNull().references(() => organizations.id);

export const patients = pgTable('patient', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  name: text().notNull(),
  phone: text(),
  email: text(),
  externalCode: text('external_code'),
  whatsappAllowed: boolean('whatsapp_allowed').notNull().default(false),
  whatsappPreferenceAt: timestamp('whatsapp_preference_at', { withTimezone: true }),
  creationKey: uuid('creation_key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.id),
  unique().on(t.organizationId, t.externalCode),
  unique().on(t.organizationId, t.creationKey),
  index().on(t.organizationId, t.name, t.id),
]);

export type ImportMatrix = { columns: string[]; rows: { cells: string[]; invalidFormula?: boolean }[] };
export type ImportSummary = { imported: number; invalid: number; duplicates: number; warnings: number };

export const patientImports = pgTable('patient_import', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  createdBy: uuid('created_by').notNull().references(() => user.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  matrix: jsonb().$type<ImportMatrix>(),
  result: jsonb().$type<ImportSummary>(),
}, (t) => [index().on(t.expiresAt).where(sql`${t.matrix} IS NOT NULL`)]);

export const professionalServices = pgTable('professional_service', {
  organizationId: organizationId(),
  professionalId: uuid('professional_id').notNull(),
  serviceId: uuid('service_id').notNull(),
  active: boolean().notNull().default(true),
  publicEnabled: boolean('public_enabled').notNull().default(false),
  durationMinutes: integer('duration_minutes'),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.professionalId, t.serviceId] }),
  check('professional_service_duration', sql`${t.durationMinutes} IS NULL OR ${t.durationMinutes} BETWEEN 5 AND 480`),
  foreignKey({ columns: [t.organizationId, t.professionalId],
    foreignColumns: [professionalProfiles.organizationId, professionalProfiles.membershipId], name: 'professional_service_professional_fk' }),
  foreignKey({ columns: [t.organizationId, t.serviceId], foreignColumns: [services.organizationId, services.id], name: 'professional_service_service_fk' }),
]);

export const scheduleBlocks = pgTable('schedule_block', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  professionalId: uuid('professional_id'),
  day: date().notNull(),
  reason: text().notNull(),
}, (t) => [
  unique().on(t.organizationId, t.professionalId, t.day).nullsNotDistinct(),
  foreignKey({ columns: [t.organizationId, t.professionalId],
    foreignColumns: [professionalProfiles.organizationId, professionalProfiles.membershipId], name: 'schedule_block_professional_fk' }),
]);

export const insuranceProviders = pgTable('insurance_provider', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  name: text().notNull(),
  key: text().notNull(),
  active: boolean().notNull().default(true),
}, (t) => [unique().on(t.organizationId, t.id), unique().on(t.organizationId, t.key)]);

export const insurancePlans = pgTable('insurance_plan', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  providerId: uuid('provider_id').notNull(),
  name: text().notNull(),
  key: text().notNull(),
  active: boolean().notNull().default(true),
}, (t) => [
  unique().on(t.organizationId, t.id),
  unique().on(t.organizationId, t.providerId, t.key),
  foreignKey({ columns: [t.organizationId, t.providerId],
    foreignColumns: [insuranceProviders.organizationId, insuranceProviders.id], name: 'insurance_plan_provider_fk' }),
]);

export const insuranceEligibility = pgTable('insurance_eligibility', {
  organizationId: organizationId(),
  planId: uuid('plan_id').notNull(),
  professionalId: uuid('professional_id').notNull(),
  serviceId: uuid('service_id').notNull(),
  amountCents: integer('amount_cents').notNull(),
  authorizationRequired: boolean('authorization_required').notNull(),
  expectedDays: integer('expected_days').notNull(),
  active: boolean().notNull().default(true),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.planId, t.professionalId, t.serviceId] }),
  foreignKey({ columns: [t.organizationId, t.planId],
    foreignColumns: [insurancePlans.organizationId, insurancePlans.id], name: 'eligibility_plan_fk' }),
  foreignKey({ columns: [t.organizationId, t.professionalId, t.serviceId],
    foreignColumns: [professionalServices.organizationId, professionalServices.professionalId, professionalServices.serviceId],
    name: 'eligibility_professional_service_fk' }),
  check('eligibility_values', sql`${t.amountCents} >= 0 AND ${t.expectedDays} BETWEEN 0 AND 365`),
]);

export const appointmentStatus = pgEnum('appointment_lifecycle', ['pending', 'confirmed', 'cancelled', 'expired']);

export const publicBookingSettings = pgTable('public_booking_settings', {
  organizationId: organizationId().primaryKey(),
  active: boolean().notNull().default(false),
  minimumNoticeMinutes: integer('minimum_notice_minutes').notNull().default(120),
  approvalWorkMinutes: integer('approval_work_minutes').notNull().default(120),
  selfServiceCutoffHours: integer('self_service_cutoff_hours').notNull().default(48),
}, (t) => [
  check('public_booking_limits', sql`${t.minimumNoticeMinutes} BETWEEN 0 AND 43200 AND ${t.selfServiceCutoffHours} BETWEEN 0 AND 720`),
  check('public_approval_limit', sql`${t.approvalWorkMinutes} BETWEEN 15 AND 1440`),
]);

export const schedulingSessions = pgTable('scheduling_session', {
  sessionHash: text('session_hash').primaryKey(),
  channel: text({ enum: ['web', 'whatsapp'] }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [index('scheduling_session_expiry').on(t.expiresAt)]);

export const appointments = pgTable('appointment', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  patientId: uuid('patient_id').notNull(),
  professionalId: uuid('professional_id').notNull(),
  professionalUserId: uuid('professional_user_id').notNull(),
  serviceId: uuid('service_id').notNull(),
  serviceLabel: text('service_label').notNull(),
  insurancePlanId: uuid('insurance_plan_id'),
  insuranceAmountCents: integer('insurance_amount_cents'),
  insuranceExpectedDays: integer('insurance_expected_days'),
  insuranceAuthorizationRef: text('insurance_authorization_ref'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  status: appointmentStatus().notNull().default('confirmed'),
  bufferMinutes: integer('buffer_minutes').notNull().default(0),
  approvalDeadline: timestamp('approval_deadline', { withTimezone: true }),
  bookingOrigin: text('booking_origin', { enum: ['administrative', 'web', 'whatsapp'] }).notNull().default('administrative'),
  pendingReason: text('pending_reason', { enum: ['manual_approval', 'payment_hold'] }),
  holdExpiresAt: timestamp('hold_expires_at', { withTimezone: true }),
  schedulingPolicyVersion: integer('scheduling_policy_version'),
  bookingPriceCents: integer('booking_price_cents'),
  bookingDepositCents: integer('booking_deposit_cents'),
  bookingTimeZone: text('booking_time_zone'),
  holdSessionHash: text('hold_session_hash'),
  holdNetworkHash: text('hold_network_hash'),
  holdRequestHash: text('hold_request_hash'),
  holdConfirmedAt: timestamp('hold_confirmed_at', { withTimezone: true }),
  manageHash: text('manage_hash').unique(),
  manageExpiresAt: timestamp('manage_expires_at', { withTimezone: true }),
  creationKey: uuid('creation_key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique().on(t.organizationId, t.id), unique().on(t.organizationId, t.creationKey),
  index().on(t.organizationId, t.startsAt),
  foreignKey({ columns: [t.organizationId, t.patientId], foreignColumns: [patients.organizationId, patients.id], name: 'appointment_patient_fk' }),
  foreignKey({ columns: [t.organizationId, t.professionalId, t.professionalUserId],
    foreignColumns: [memberships.organizationId, memberships.id, memberships.userId], name: 'appointment_membership_fk' }),
  foreignKey({ columns: [t.organizationId, t.professionalId, t.serviceId],
    foreignColumns: [professionalServices.organizationId, professionalServices.professionalId, professionalServices.serviceId],
    name: 'appointment_professional_service_fk' }),
  foreignKey({ columns: [t.organizationId, t.insurancePlanId],
    foreignColumns: [insurancePlans.organizationId, insurancePlans.id], name: 'appointment_plan_fk' }),
  check('appointment_insurance_snapshot', sql`(${t.insurancePlanId} IS NULL) = (${t.insuranceAmountCents} IS NULL)
    AND (${t.insurancePlanId} IS NULL) = (${t.insuranceExpectedDays} IS NULL)`),
  check('appointment_interval', sql`${t.endsAt} > ${t.startsAt}`),
  check('appointment_buffer_range', sql`${t.bufferMinutes} BETWEEN 0 AND 120`),
  check('appointment_management', sql`(${t.manageHash} IS NULL) = (${t.manageExpiresAt} IS NULL)
    AND (${t.status} <> 'pending' OR ${t.pendingReason} IS NOT NULL)
    AND (${t.pendingReason} IS DISTINCT FROM 'manual_approval' OR ${t.approvalDeadline} IS NOT NULL)
    AND (${t.pendingReason} IS DISTINCT FROM 'payment_hold' OR ${t.approvalDeadline} IS NULL)`),
]);

export const appointmentHistory = pgTable('appointment_history', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  appointmentId: uuid('appointment_id').notNull(),
  actorId: uuid('actor_id').references(() => user.id),
  actorKind: text('actor_kind', { enum: ['account', 'public', 'system'] }).notNull().default('account'),
  action: text('action', { enum: ['booked', 'rescheduled', 'cancelled', 'requested', 'approved', 'expired', 'attendance_confirmed'] }).notNull(),
  previousStart: timestamp('previous_start', { withTimezone: true }),
  nextStart: timestamp('next_start', { withTimezone: true }),
  reason: text(),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.organizationId, t.appointmentId],
    foreignColumns: [appointments.organizationId, appointments.id], name: 'appointment_history_fk' }),
  index().on(t.organizationId, t.appointmentId, t.recordedAt),
  check('appointment_history_actor', sql`(${t.actorKind} = 'account' AND ${t.actorId} IS NOT NULL)
    OR (${t.actorKind} IN ('public', 'system') AND ${t.actorId} IS NULL)`),
]);

export const appointmentPresence = pgTable('appointment_presence', {
  organizationId: organizationId(),
  appointmentId: uuid('appointment_id').notNull(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.appointmentId] }),
  foreignKey({ columns: [t.organizationId, t.appointmentId],
    foreignColumns: [appointments.organizationId, appointments.id], name: 'appointment_presence_fk' }),
]);

export const appointmentReminders = pgTable('appointment_reminder', {
  organizationId: organizationId(),
  eventId: uuid('event_id').notNull(),
  expectedStart: timestamp('expected_start', { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.eventId] }),
  foreignKey({ columns: [t.organizationId, t.eventId],
    foreignColumns: [outbox.organizationId, outbox.id], name: 'appointment_reminder_event_fk' }),
]);

export const simulatedDeliveries = pgTable('simulated_delivery', {
  organizationId: organizationId(),
  eventId: uuid('event_id').notNull(),
  type: text().notNull(),
  maskedRecipient: text('masked_recipient').notNull(),
  content: text().notNull(),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.eventId] }),
  foreignKey({ columns: [t.organizationId, t.eventId],
    foreignColumns: [outbox.organizationId, outbox.id], name: 'simulated_delivery_event_fk' }),
]);
