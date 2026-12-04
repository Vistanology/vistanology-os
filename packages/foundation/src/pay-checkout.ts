import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from './database.js';
import { monetaryCents, providerRef, ProviderFailure } from './pay-provider.js';
import { checkoutNotification, checkoutUrl, infinitePayAccount } from './pay-infinitepay.js';
import type { CheckoutCapture, CheckoutNotification, HostedCheckout } from './pay-infinitepay.js';

export { checkoutNotification };
export const publicCheckout = z.object({ url: checkoutUrl, expiresAt: z.coerce.date() });
export const checkoutWebhookToken = z.string().regex(/^[a-f0-9]{64}$/);

const work = z.object({
  id: z.uuid(), lease: z.uuid(), connection: z.uuid(), operation: z.enum(['issue', 'verify', 'skip', 'unknown']),
  account: infinitePayAccount, accountCurrent: infinitePayAccount, environment: z.enum(['local', 'production']),
  credentialRef: z.string(), externalReference: providerRef, amountCents: monetaryCents, holdDeadline: z.coerce.date(),
  invoice: providerRef.nullable(), transaction: providerRef.nullable(),
});
export type CheckoutWork = z.infer<typeof work>;
type Result = { kind: 'skip' | 'unknown' | 'unconfirmed' | 'transport' | 'configuration' | 'rejected' }
  | { kind: 'linked'; url: string } | (CheckoutCapture & { kind: 'verified' });

export async function acceptCheckoutEvent(db: Database, connection: string, token: string, event: CheckoutNotification) {
  const digest = createHash('sha256').update(token).digest('hex');
  const { rows: [row] } = await db.execute(sql`select vista_private.pay_checkout_accept(
    ${connection},${digest},${event.order_nsu},${event.invoice_slug},${event.transaction_nsu}) as accepted`);
  return row?.accepted === true;
}

async function execute(job: CheckoutWork, resolve: (job: CheckoutWork) => HostedCheckout): Promise<Result> {
  if (job.operation === 'skip' || job.operation === 'unknown') return { kind: job.operation };
  if (job.account !== job.accountCurrent) return { kind: 'configuration' };
  try {
    const provider = resolve(job);
    if (job.operation === 'issue') {
      return { kind: 'linked', url: checkoutUrl.parse(await provider.create(job.externalReference, job.amountCents, job.holdDeadline)) };
    }
    const query = checkoutNotification.parse({
      order_nsu: job.externalReference, invoice_slug: job.invoice, transaction_nsu: job.transaction,
    });
    const receipt = await provider.verify(query);
    return receipt ? { kind: 'verified', ...receipt } : { kind: 'unconfirmed' };
  } catch (error) {
    if (error instanceof ProviderFailure && (error.code === 'configuration' || error.code === 'rejected')) return { kind: error.code };
    return { kind: job.operation === 'issue' ? 'unknown' : 'transport' };
  }
}

export async function processCheckoutJob(
  db: Database, resolve: (job: CheckoutWork) => HostedCheckout, includeProduction = false,
) {
  const { rows: [row] } = await db.execute(sql`select vista_private.pay_checkout_claim(${includeProduction}) as job`);
  if (!row?.job) return 'idle';
  const job = work.parse(row.job);
  const result = await execute(job, resolve);
  const { rows: [saved] } = await db.execute(sql`select vista_private.pay_checkout_finish(
    ${job.id},${job.lease},${job.operation === 'verify'},${JSON.stringify(result)}::jsonb) as saved`);
  return saved?.saved === true ? 'processed' : 'lease_lost';
}
