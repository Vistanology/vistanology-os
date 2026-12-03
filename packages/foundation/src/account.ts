import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { setActor } from './access.js';
import type { Database } from './database.js';
import { session, userPreferences } from './schema.js';

const hubStamp = z.iso.datetime({ offset: true });
const hubFeed = z.object({
  unread: z.number().int().nonnegative(),
  notices: z.array(z.object({ id: z.uuid(), organizationId: z.uuid(), organizationName: z.string(),
    category: z.string(), event: z.string(), resourceId: z.uuid(), createdAt: hubStamp, readAt: hubStamp.nullable() })),
  activity: z.array(z.object({ id: z.uuid(), organizationId: z.uuid(), organizationName: z.string(),
    action: z.string(), createdAt: hubStamp })),
});

export function readPersonalHub(db: Database, actorId: string) {
  return db.transaction(async tx => {
    await setActor(tx, actorId);
    const { rows: [result] } = await tx.execute<{ value: unknown }>(sql`select vista_private.personal_hub() as value`);
    return hubFeed.parse(result?.value);
  });
}

const personalNotices = z.object({
  items: hubFeed.shape.notices, matched: z.number().int().nonnegative(), unread: z.number().int().nonnegative(),
  page: z.number().int().positive(), hasNext: z.boolean(),
});

export function readPersonalNotices(db: Database, actorId: string, category: string | null, organizationId: string | null, page: number) {
  return db.transaction(async tx => {
    await setActor(tx, actorId);
    const { rows: [result] } = await tx.execute<{ value: unknown }>(sql`
      select vista_private.personal_notices(${category}, ${organizationId}, ${page}) as value`);
    return personalNotices.parse(result?.value);
  });
}

export async function listAccountSessions(db: Database, userId: string, currentId: string) {
  const entries = await db.select({
    id: session.id, userAgent: session.userAgent, lastSeenAt: session.updatedAt, startedAt: session.createdAt,
  }).from(session).where(and(eq(session.userId, userId), gt(session.expiresAt, sql`statement_timestamp()`)))
    .orderBy(desc(sql`${session.id} = ${currentId}::uuid`), desc(session.createdAt)).limit(100);
  return entries.map((entry) => ({ ...entry, current: entry.id === currentId }));
}

export async function findSessionToken(db: Database, userId: string, sessionId: string) {
  const [entry] = await db.select({ token: session.token }).from(session).where(and(
    eq(session.userId, userId), eq(session.id, sessionId), gt(session.expiresAt, sql`statement_timestamp()`),
  ));
  return entry?.token;
}

export function readPreferences(db: Database, actorId: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actorId);
    const [preferences] = await tx.select({ timeZone: userPreferences.timeZone }).from(userPreferences)
      .where(eq(userPreferences.userId, actorId));
    return preferences ?? { timeZone: 'America/Sao_Paulo' };
  });
}

export function savePreferences(db: Database, actorId: string, timeZone: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actorId);
    await tx.insert(userPreferences).values({ userId: actorId, timeZone })
      .onConflictDoUpdate({ target: userPreferences.userId, set: { timeZone } });
    return { timeZone };
  });
}
