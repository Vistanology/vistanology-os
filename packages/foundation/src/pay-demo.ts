import { sql } from 'drizzle-orm';
import type { Database } from './database.js';
import { paymentSnapshot, ProviderFailure } from './pay-provider.js';
import type { PaymentProvider } from './pay-provider.js';

export const alineDemoSlug = 'vista-aline-demo';
export const alineDemoAlias = 'aline-demo';

export function persistentDemoPayment(db: Database, connection: string, owner: string): PaymentProvider {
  async function read(reference: string, operation: 'read' | 'create' | 'cancel' = 'read') {
    const { rows: [row] } = await db.execute(sql`select vista_private.demo_pay_provider(
      ${connection},${reference},${operation}) as charge`);
    return row?.charge ? paymentSnapshot.parse(row.charge) : null;
  }
  return {
    async account() { return owner; },
    async create(input) {
      const result = await read(input.externalReference,'create');
      if (!result) throw new ProviderFailure('rejected');
      return result;
    },
    retrieve: read,
    async find(reference) {
      const result = await read(reference);
      return result ? [result] : [];
    },
    async qr(id) {
      if (!(await read(id))) throw new ProviderFailure('rejected');
      return { copyPaste:'SIMULADO-SEM-VALOR-' + id, expiresAt:new Date(Date.now()+3_600_000).toISOString(),
        imageBase64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=' };
    },
    async cancel(id) { return (await read(id,'cancel'))?.status === 'cancelled'; },
    async refund() { throw new ProviderFailure('rejected'); },
    async refunds() { return []; },
  };
}

export async function simulateDemoReceipt(db: Database, intent: string) {
  const { rows: [row] } = await db.execute(sql`select vista_private.demo_pay_receive(${intent}) as accepted`);
  return row?.accepted === true;
}
