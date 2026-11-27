import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { setActor } from './access.js';
import type { Database } from './database.js';
import { session, userPreferences } from './schema.js';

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
