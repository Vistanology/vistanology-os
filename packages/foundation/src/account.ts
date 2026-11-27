import { eq } from 'drizzle-orm';
import { setActor } from './access.js';
import type { Database } from './database.js';
import { userPreferences } from './schema.js';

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
