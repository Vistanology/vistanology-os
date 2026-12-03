import { randomBytes } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { connect, databaseConfig, localDirectory } from '../packages/foundation/src/index.js';
import { account, session, user } from '../packages/foundation/src/auth-schema.js';

const database = databaseConfig('migration');
const url = new URL(database);
const [action, ...otherArguments] = process.argv.slice(2);
if (action !== '--apply' || otherArguments.length || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/vista_dev') {
  throw new Error('A rotação exige --apply e a base local vista_dev.');
}
const accounts = new Set(['alex', 'rita', 'operacao', 'primeiro-dia', 'nina', 'davi', 'bia', 'leo', 'sol'].map(name => name + '@vista-demo.test'));
const file = join(localDirectory(), 'demo-password.txt');
const staged = file + '.rotation';
const admin = connect(database);
try {
  const result = await admin.db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('vista_dev:demo-password-rotation', 0))`);
    const old = (await readFile(file, 'utf8')).trim();
    try { await writeFile(staged, randomBytes(24).toString('base64url'), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error; }
    const password = (await readFile(staged, 'utf8')).trim();
    if (password.length < 32 || old === password) throw new Error('O arquivo de rotação está inválido.');
    const candidates = await tx.select({ id: account.id, userId: user.id, email: user.email, hash: account.password })
      .from(account).innerJoin(user, eq(user.id, account.userId))
      .where(and(eq(account.providerId, 'credential'), sql`${user.email} LIKE '%@vista-demo.test'`));
    const configured = new Set(candidates.map(entry => entry.email));
    if ([...accounts].some(email => !configured.has(email))) throw new Error('Uma conta sintética esperada está ausente.');
    const affected = [];
    for (const entry of candidates) {
      if (accounts.has(entry.email) || (entry.hash && await verifyPassword({ hash: entry.hash, password: old }))) affected.push(entry);
    }
    const updatedAt = new Date();
    for (const entry of affected) {
      await tx.update(account).set({ password: await hashPassword(password), updatedAt }).where(eq(account.id, entry.id));
    }
    const revoked = await tx.delete(session).where(inArray(session.userId, affected.map(entry => entry.userId))).returning({ id: session.id });
    return { accounts: affected.length, revokedSessions: revoked.length };
  });
  await rename(staged, file);
  console.log(JSON.stringify(result));
} catch {
  console.error('A rotação não foi finalizada. Preserve o arquivo privado intermediário para reexecução.');
  process.exitCode = 1;
} finally { await admin.close(); }
