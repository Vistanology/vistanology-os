import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from './database.js';
import { paymentSnapshot, pixInstructions, ProviderFailure, refundSnapshot } from './pay-provider.js';
import type { PaymentProvider, PaymentSnapshot, PixInstructions, RefundSnapshot } from './pay-provider.js';

const connection = z.object({
  id: z.uuid(), provider: z.enum(['simulated', 'asaas']), environment: z.enum(['local', 'sandbox']),
  account: z.string(), credentialRef: z.string(), customerRef: z.string().nullable(),
});
const jobSchema = z.object({
  id: z.uuid(), lease: z.uuid(), attempts: z.number().int().positive(),
  operation: z.enum(['issue','lookup','inspect','event','refund_submit','refund_lookup','skip']), liveHold: z.boolean(),
  connection: connection.nullable(),
  intent: z.object({ id: z.uuid(), state: z.string(), externalReference: z.string(), providerCharge: z.string().nullable(),
    amountCents: z.number().int().positive(), holdDeadline: z.coerce.date(), account: z.string(), hasQr: z.boolean() }).nullable(),
  event: z.object({ charge: z.string(), type: z.string() }).nullable(),
  refund: z.object({ id: z.uuid(), amountCents: z.number().int().positive() }).nullable(),
});
export type PayConnection = z.infer<typeof connection>;
type Work = z.infer<typeof jobSchema>;
type Failure = 'skip' | 'submission_unknown' | 'lookup_empty' | 'duplicate_reference' | 'configuration' |
  'account_mismatch' | 'refund_ambiguous' | 'provider_error' | 'rejected' | 'missing';
type Outcome =
  { kind: Failure } |
  { kind: 'bind'; account: string; charge: PaymentSnapshot } |
  { kind: 'observation'; account: string; charge: PaymentSnapshot; qr?: PixInstructions; refunds: RefundSnapshot[] };

function observe(account: string, charge: PaymentSnapshot, qr?: PixInstructions, refunds: RefundSnapshot[] = []): Outcome {
  const entries = refundSnapshot.array().max(100).parse(refunds);
  const markers = entries.flatMap((entry) => entry.marker ? [entry.marker] : []);
  if (new Set(markers).size !== markers.length) return { kind: 'refund_ambiguous' };
  return { kind: 'observation', account, charge: paymentSnapshot.parse(charge), qr: qr && pixInstructions.parse(qr), refunds: entries };
}

async function perform(job: Work, resolve: (settings: PayConnection) => PaymentProvider): Promise<Outcome> {
  if (job.operation === 'skip') return { kind: 'skip' };
  if (!job.connection) throw new ProviderFailure('configuration');
  const provider = resolve(job.connection);
  const account = await provider.account();
  if (account !== job.connection.account || (job.intent && account !== job.intent.account)) return { kind: 'account_mismatch' };

  if (job.operation === 'issue' && job.intent) {
    const charge = await provider.create(job.intent);
    return { kind: 'bind', account, charge: paymentSnapshot.parse(charge) };
  }
  if (job.operation === 'lookup' && job.intent) {
    const matches = await provider.find(job.intent.externalReference);
    if (matches.length > 1) return { kind: 'duplicate_reference' };
    if (matches.length === 0) return { kind: 'lookup_empty' };
    return { kind: 'bind', account, charge: paymentSnapshot.parse(matches[0]) };
  }

  const id = job.event?.charge ?? job.intent?.providerCharge;
  if (!id) return { kind: 'missing' };
  const charge = await provider.retrieve(id);
  if (!charge) return { kind: 'missing' };
  const safeOrigin = charge.id === id && charge.externalReference === job.intent?.externalReference
    && charge.method === 'PIX' && charge.currency === 'BRL';

  if (job.refund && safeOrigin) {
    const marker = 'vista-pay-' + job.refund.id;
    const known = await provider.refunds(id);
    const current = observe(account, charge, undefined, known);
    if (current.kind !== 'observation' || job.operation !== 'refund_submit' || known.some((entry) => entry.marker === marker)) {
      return current;
    }
    const reserved = known.filter((entry) => entry.status !== 'failed').reduce((cents, entry) => cents + entry.amountCents, 0);
    if (reserved + job.refund.amountCents > charge.amountCents) return { kind: 'rejected' };
    await provider.refund(id, { marker, amountCents: job.refund.amountCents });
    return observe(account, charge, undefined, await provider.refunds(id));
  }

  if (job.operation === 'inspect' && safeOrigin && charge.status === 'payable') {
    if (!job.liveHold) {
      const cancelled = await provider.cancel(id);
      const current = await provider.retrieve(id);
      if (current) return observe(account, current);
      if (cancelled) return observe(account, { ...charge, status: 'cancelled' });
      return { kind: 'missing' };
    }
    const qr = job.intent?.hasQr || charge.amountCents !== job.intent?.amountCents ? undefined : await provider.qr(id);
    return observe(account, charge, qr);
  }

  const includeRefunds = safeOrigin && (['refunding','refunded'].includes(charge.status)
    || Boolean(job.event?.type.includes('REFUND'))
    || ['refund_pending','refunded'].includes(job.intent?.state ?? ''));
  return observe(account, charge, undefined, includeRefunds ? await provider.refunds(id) : []);
}

function failed(job: Work, error: unknown): Outcome {
  if (error instanceof ProviderFailure && error.code === 'configuration') return { kind: 'configuration' };
  if (error instanceof ProviderFailure && error.code === 'rejected') return { kind: 'rejected' };
  return { kind: job.operation === 'issue' || job.operation === 'refund_submit' ? 'submission_unknown' : 'provider_error' };
}

export async function processPayJob(db: Database, resolve: (settings: PayConnection) => PaymentProvider) {
  const { rows: [row] } = await db.execute(sql`select vista_private.pay_claim() as job`);
  if (!row?.job) return 'idle';
  const job = jobSchema.parse(row.job);
  let result: Outcome;
  try { result = await perform(job, resolve); } catch (error) { result = failed(job, error); }
  const { rows: [saved] } = await db.execute(sql`select vista_private.pay_finish(
    ${job.id}, ${job.lease}, ${JSON.stringify(result)}::jsonb
  ) as saved`);
  return saved?.saved === true ? 'processed' : 'lease_lost';
}
