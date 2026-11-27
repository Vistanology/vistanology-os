import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { organizations, user } from './core-schema.js';
import { appointments } from './health-schema.js';

const org = () => uuid('organization_id').notNull().references(() => organizations.id);
const stamp = (name: string) => timestamp(name, { withTimezone: true });
const appt = () => uuid('appointment_id').notNull();

export const receptionCheckIns = pgTable('reception_check_in', {
  organizationId: org(),
  appointmentId: appt(),
  actorId: uuid('actor_id').notNull().references(() => user.id),
  arrivedAt: stamp('arrived_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.appointmentId] }),
  foreignKey({ columns: [t.organizationId, t.appointmentId], foreignColumns: [appointments.organizationId, appointments.id], name: 'reception_check_in_appointment_fk' }),
]);

export const administrativeEncounters = pgTable('administrative_encounter', {
  organizationId: org(),
  appointmentId: appt(),
  professionalUserId: uuid('professional_user_id').notNull().references(() => user.id),
  startedAt: stamp('started_at').notNull().defaultNow(),
  startedBy: uuid('started_by').notNull().references(() => user.id),
  completedAt: stamp('completed_at'),
  completedBy: uuid('completed_by').references(() => user.id),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.appointmentId] }),
  foreignKey({ columns: [t.organizationId, t.appointmentId],
    foreignColumns: [receptionCheckIns.organizationId, receptionCheckIns.appointmentId], name: 'encounter_check_in_fk' }),
  uniqueIndex().on(t.professionalUserId).where(sql`${t.completedAt} IS NULL`),
  check('encounter_timestamps', sql`(${t.completedAt} IS NULL AND ${t.completedBy} IS NULL)
    OR (${t.completedAt} >= ${t.startedAt} AND ${t.completedBy} IS NOT NULL)`),
]);

export const noShows = pgTable('reception_no_show', {
  organizationId: org(),
  appointmentId: appt(),
  actorId: uuid('actor_id').notNull().references(() => user.id),
  recordedAt: stamp('recorded_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.organizationId, t.appointmentId] }),
  foreignKey({ columns: [t.organizationId, t.appointmentId], foreignColumns: [appointments.organizationId, appointments.id], name: 'no_show_appointment_fk' }),
]);

export const returnRequests = pgTable('return_request', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  encounterId: uuid('encounter_appointment_id').notNull(),
  appointmentId: uuid('booked_appointment_id'),
  targetDate: date('target_date').notNull(),
  suggestedMinutes: integer('suggested_minutes').notNull(),
  billing: text({ enum: ['free', 'charged', 'insurance', 'review'] }).notNull(),
  examReview: boolean('exam_review').notNull().default(false),
  createdAt: stamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex().on(t.organizationId, t.encounterId),
  uniqueIndex().on(t.organizationId, t.appointmentId).where(sql`${t.appointmentId} IS NOT NULL`),
  foreignKey({ columns: [t.organizationId, t.encounterId],
    foreignColumns: [administrativeEncounters.organizationId, administrativeEncounters.appointmentId], name: 'return_encounter_fk' }),
  foreignKey({ columns: [t.organizationId, t.appointmentId], foreignColumns: [appointments.organizationId, appointments.id], name: 'return_booking_fk' }),
  check('return_duration_billing', sql`${t.suggestedMinutes} BETWEEN 5 AND 480 AND ${t.billing} IN ('free', 'charged', 'insurance', 'review')`),
]);

export const staffNotifications = pgTable('staff_notification', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: org(),
  userId: uuid('user_id').notNull().references(() => user.id),
  appointmentId: appt(),
  event: text().notNull(),
  createdAt: stamp('created_at').notNull().defaultNow(),
  readAt: stamp('read_at'),
}, (t) => [
  foreignKey({ columns: [t.organizationId, t.appointmentId],
    foreignColumns: [appointments.organizationId, appointments.id], name: 'staff_notification_appointment_fk' }),
  index().on(t.organizationId, t.userId, t.createdAt, t.id),
]);
