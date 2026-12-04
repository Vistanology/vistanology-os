import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import type { Database, DatabaseCommands } from './database.js';
import { monetaryCents, paymentEvent, pixInstructions } from './pay-provider.js';
import { paymentCapabilities } from './pay-infinitepay.js';
import { publicCheckout } from './pay-checkout.js';
import { publicToken } from './public-booking.js';
import { holdTokenHash, schedulingSessionHash } from './scheduling.js';

export { paymentEvent };

export const payPublicInput = z.strictObject({ token: publicToken });
export const refundRequest = z.strictObject({
  requestKey: z.uuid(), amountCents: monetaryCents, reason: z.string().trim().min(3).max(240),
});
export const payListing = z.strictObject({ before: z.iso.datetime().optional(), id: z.uuid().optional() })
  .refine(({ before, id }) => Boolean(before) === Boolean(id));

const publicIntent = z.object({
  id: z.uuid(), state: z.enum(['requested','issuing','payable','received','submission_unknown',
    'expired','cancelled','failed','review','refund_pending','refunded']),
  application: z.enum(['unapplied','scheduled','review']), amountCents: monetaryCents,
  currency: z.literal('BRL'), environment: z.enum(['local','sandbox','production']), holdDeadline: z.coerce.date(),
  reservationState: z.enum(['pending','confirmed','expired','cancelled']), pix: pixInstructions.nullable(),
  provider: z.enum(['simulated','asaas','infinitepay','manual_pix']), checkout: publicCheckout.nullable(), manualPix: z.string().min(8).max(140).nullable(),
});

export async function publicPayment(db: DatabaseCommands, token: string, session: string, create: boolean, trace: string) {
  const { rows: [row] } = await db.execute(sql`select vista_private.pay_public_intent(
    ${holdTokenHash(token)}, ${schedulingSessionHash(session)}, ${create}, ${trace}) as payment`);
  if (!row?.payment) throw new AccessError('unavailable');
  const payment = publicIntent.parse(row.payment);
  return { ...payment, presentation: paymentCapabilities[payment.provider].presentation };
}

export async function acceptPaymentEvent(db: Database, connection: string, token: string, event: z.infer<typeof paymentEvent>) {
  const digest = createHash('sha256').update(token).digest('hex');
  const { rows: [row] } = await db.execute(sql`select vista_private.pay_accept_event(
    ${connection},${digest},${event.id},${event.event},${event.payment.id}) as accepted`);
  return row?.accepted === true;
}

export function listPayments(db: Database, actor: string, organization: string, cursor: z.infer<typeof payListing>) {
  return withOrganization(db, actor, organization, organizationPermissions.financeRead, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_read(
      ${organization},${cursor.before ?? null},${cursor.id ?? null}) as listing`);
    if (!row?.listing) throw new AccessError('unavailable');
    return row.listing;
  });
}

export function paymentDetails(db: Database, actor: string, organization: string, intent: string) {
  return withOrganization(db, actor, organization, organizationPermissions.financeRead, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_detail(${organization},${intent})
      || vista_private.pay_reconciliation_detail(${organization},${intent}) as detail`);
    if (!row?.detail) throw new AccessError('unavailable');
    return row.detail;
  });
}

export function paymentReviews(db: Database, actor: string, organization: string, cursor: z.infer<typeof payListing>) {
  return withOrganization(db, actor, organization, organizationPermissions.financeRead, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_review_page(
      ${organization},${cursor.before ?? null},${cursor.id ?? null}) as reviews`);
    if (!row?.reviews) throw new AccessError('unavailable');
    return row.reviews;
  });
}

export function requestPaymentRefund(
  db: Database, actor: string, organization: string, intent: string, input: z.infer<typeof refundRequest>, trace: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.financeAdjust, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_request_refund(
      ${organization},${intent},${input.requestKey},${input.amountCents},${input.reason},${trace}) as refund`);
    if (!row?.refund) throw new AccessError('unavailable');
    return row.refund;
  });
}

export function paymentIntegrationReadiness(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.financeRead, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_integration_readiness(${organization}) as readiness`);
    if (!row?.readiness) throw new AccessError('unavailable');
    return row.readiness;
  });
}
