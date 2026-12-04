import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import type { Database } from './database.js';

export const handoffCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.enum(['take','resume','resolve']), key: z.uuid() }),
  z.strictObject({ action: z.literal('send'), key: z.uuid(), message: z.string().trim().min(1).max(500) }),
]);

export function readHandoff(db: Database, actor: string, organization: string, conversation: string | null) {
  return withOrganization(db, actor, organization, organizationPermissions.receptionView, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.reception_staff_read(${organization},${conversation}) as result`);
    if (!row?.result) throw new AccessError('unavailable');
    return row.result;
  });
}

export function changeHandoff(db: Database, actor: string, organization: string, conversation: string,
  input: z.infer<typeof handoffCommand>, secret: string, trace: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.agendaManage, async tx => {
    const body = input.action === 'send' ? input.message : '';
    const fingerprint = createHmac('sha256', secret).update(JSON.stringify(input)).digest('hex');
    const { rows: [row] } = await tx.execute(sql`select vista_private.reception_staff_command(
      ${organization},${conversation},${input.action},${body},${input.key},${fingerprint},${trace}) as result`);
    if (!row?.result) throw new AccessError('unavailable');
    return row.result;
  });
}

export const allowedTemplate = z.strictObject({
  key: z.uuid(), name: z.string().regex(/^[a-z0-9_]{1,100}$/), language: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/),
});

export function queueHandoffTemplate(db: Database, actor: string, organization: string, conversation: string,
  input: z.infer<typeof allowedTemplate>, trace: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.agendaManage, async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.whatsapp_queue_template(
      ${organization},${conversation},${input.key},${input.name},${input.language},${trace}) as queued`);
    if (row?.queued !== true) throw new AccessError('unavailable');
    return { queued: true };
  });
}

export async function notifyReceptionBooking(db: Database) {
  const { rows:[row] } = await db.execute(sql`select vista_private.reception_notify_booking() as processed`);
  return row?.processed===true;
}
