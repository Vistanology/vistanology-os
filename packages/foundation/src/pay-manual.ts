import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import type { Database } from './database.js';
import { monetaryCents, providerRef } from './pay-provider.js';

export const manualReceipt = z.strictObject({ reference: providerRef, amountCents: monetaryCents, paidAt: z.iso.datetime() });
const target = z.strictObject({ requestKey: z.uuid(), charge: providerRef });
export const externalRefund = z.discriminatedUnion('action', [
  target.extend({ action: z.literal('request'), amountCents: monetaryCents, reason: z.string().trim().min(3).max(240) }),
  target.extend({ action: z.enum(['wait', 'dispute']) }),
  target.extend({ action: z.literal('report'), externalRef: providerRef }),
  target.extend({ action: z.literal('verify'), externalRef: providerRef, amountCents: monetaryCents }),
]);

export function confirmManualPix(db: Database, actor: string, organization: string, intent: string,
  evidence: z.infer<typeof manualReceipt>, trace: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.financeReceive, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_manual_receive(
      ${organization},${intent},${evidence.reference},${evidence.amountCents},${evidence.paidAt},${trace}) as result`);
    if (!row?.result) throw new AccessError('unavailable');
    return row.result;
  });
}

export function commandExternalRefund(db: Database, actor: string, organization: string, intent: string,
  command: z.infer<typeof externalRefund>, trace: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.financeAdjust, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.pay_external_refund_command(
      ${organization},${intent},${command.charge},${command.requestKey},${command.action},
      ${'amountCents' in command ? command.amountCents : null},${'reason' in command ? command.reason : null},
      ${'externalRef' in command ? command.externalRef : null},${trace}) as result`);
    if (!row?.result) throw new AccessError('unavailable');
    return row.result;
  });
}
