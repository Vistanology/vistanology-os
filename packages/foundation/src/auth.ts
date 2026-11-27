import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import * as schema from './auth-schema.js';
import type { Database } from './database.js';

type LocalMail = { type: 'verify-email' | 'reset-password'; to: string; url: string };

export async function writeLocalMail(directory: string, mail: LocalMail) {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, randomUUID() + '.json'), JSON.stringify({
    source: 'simulated-local', ...mail, createdAt: new Date().toISOString(),
  }), { flag: 'wx', mode: 0o600 });
}

export function createAuth(
  db: Database,
  options: { origin: string; secret: string; mail: (mail: LocalMail) => Promise<void> },
) {
  return betterAuth({
    appName: 'Vistanology OS',
    baseURL: options.origin,
    basePath: '/api/auth',
    trustedOrigins: [options.origin],
    secret: options.secret,
    database: drizzleAdapter(db, { provider: 'pg', schema, transaction: true }),
    advanced: {
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: ['x-vista-peer-ip'] },
    },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 100 },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => options.mail({ type: 'reset-password', to: user.email, url }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user, url }) => options.mail({ type: 'verify-email', to: user.email, url }),
    },
    verification: { storeIdentifier: 'hashed' },
    session: { cookieCache: { enabled: false } },
  });
}

export type Auth = ReturnType<typeof createAuth>;
