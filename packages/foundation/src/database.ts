import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema.js';

export function connect(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 8, connectionTimeoutMillis: 15_000 });
  return { db: drizzle(pool, { schema }), close: () => pool.end(), pool };
}

export type Database = ReturnType<typeof connect>['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type DatabaseCommands = Pick<Database, 'execute'>;
export type DatabaseTransactions = Pick<Database, 'transaction'>;
