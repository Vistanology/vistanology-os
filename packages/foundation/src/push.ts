import { sql } from 'drizzle-orm';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import type { Database } from './database.js';

export type PushSubscriptionData = { endpoint: string; keys: { p256dh: string; auth: string } };

const provider = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9]+\.notify\.windows\.com)$/;
export function isPushProvider(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash && provider.test(url.hostname);
  } catch { return false; }
}

export function readPushStatus(db: Database, actor: string, organization: string, session: string) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => {
    const { rows: [entry] } = await tx.execute<{ active: boolean }>(sql`
      select vista_private.staff_push_status(${organization},${session}) as active`);
    return entry?.active === true;
  });
}

export function changePushStatus(db: Database, actor: string, organization: string, session: string, subscription?: PushSubscriptionData) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => {
    const result = subscription ? sql`vista_private.save_staff_push(${organization},${session},
      ${subscription.endpoint},${subscription.keys.p256dh},${subscription.keys.auth})`
      : sql`vista_private.remove_staff_push(${organization},${session})`;
    const { rows: [entry] } = await tx.execute<{ saved: boolean }>(sql`select ${result} as saved`);
    if (!entry?.saved) throw new AccessError('unavailable');
    return { active: Boolean(subscription) };
  });
}

export async function claimPush(db: Database) {
  const { rows: [job] } = await db.execute<{ id: string; lease: string; address: string; browser_key: string; auth_secret: string }>(
    sql`select * from vista_private.claim_staff_push()`,
  );
  return job ? { id: job.id, lease: job.lease, subscription: {
    endpoint: job.address, keys: { p256dh: job.browser_key, auth: job.auth_secret },
  } } : undefined;
}

export function finishPush(db: Database, id: string, lease: string, result: 'sent' | 'gone' | 'retry' | 'rejected') {
  return db.execute(sql`select vista_private.finish_staff_push(${id},${lease},${result})`);
}

export function cleanupPush(db: Database) {
  return db.execute(sql`select vista_private.cleanup_staff_push()`);
}
