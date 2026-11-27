import { bigint, boolean, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const dateTime = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = () => ({
  createdAt: dateTime('created_at').notNull().defaultNow(),
  updatedAt: dateTime('updated_at').notNull().defaultNow(),
});

export const user = pgTable('auth_user', {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text(),
  ...timestamps(),
});

export const session = pgTable('auth_session', {
  id: uuid().defaultRandom().primaryKey(),
  token: text().notNull().unique(),
  userId: uuid('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: dateTime('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  ...timestamps(),
}, (table) => [index().on(table.userId)]);

export const account = pgTable('auth_account', {
  id: uuid().defaultRandom().primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: uuid('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  password: text(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: dateTime('access_token_expires_at'),
  refreshTokenExpiresAt: dateTime('refresh_token_expires_at'),
  scope: text(),
  ...timestamps(),
}, (table) => [unique().on(table.providerId, table.accountId), index().on(table.userId)]);

export const verification = pgTable('auth_verification', {
  id: uuid().defaultRandom().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: dateTime('expires_at').notNull(),
  ...timestamps(),
}, (table) => [index().on(table.identifier)]);

export const rateLimit = pgTable('auth_rate_limit', {
  id: uuid().defaultRandom().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});
