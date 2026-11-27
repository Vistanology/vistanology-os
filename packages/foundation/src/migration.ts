import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './database.js';

export function runMigrations(db: Database) {
  return migrate(db, { migrationsFolder: join(import.meta.dirname, '../migrations') });
}
