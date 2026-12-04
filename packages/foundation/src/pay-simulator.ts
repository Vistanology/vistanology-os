import { createHash } from 'node:crypto';
import { ProviderFailure } from './pay-provider.js';
import type { PaymentProvider, PaymentSnapshot, RefundSnapshot } from './pay-provider.js';

const stable = (reference: string) => createHash('sha256').update(reference).digest('hex').slice(0, 32);

export class SimulatedPixProvider implements PaymentProvider {
  readonly charges = new Map<string, PaymentSnapshot>();
  readonly refundsByCharge = new Map<string, RefundSnapshot[]>();
  issueCalls = 0;
  refundCalls = 0;
  cancelCalls = 0;
  failIssue: 'before' | 'after' | undefined;
  failRefund: 'after' | 'insufficient' | undefined;
  beforeCancel?: (id: string) => void;
  onRetrieve?: (id: string) => Promise<void>;

  constructor(public owner: string) {}

  async account() { return this.owner; }

  async create(input: { externalReference: string; amountCents: number }) {
    this.issueCalls++;
    if (this.failIssue === 'before') throw new ProviderFailure('transport');
    const id = 'sim_' + stable(input.externalReference + ':' + this.issueCalls);
    const charge: PaymentSnapshot = { id, externalReference: input.externalReference, method: 'PIX', currency: 'BRL',
      amountCents: input.amountCents, netCents: null, status: 'payable', receiptRef: null, paidAt: null, paidDate: null };
    this.charges.set(id, charge);
    if (this.failIssue === 'after') throw new ProviderFailure('transport');
    return charge;
  }

  async retrieve(id: string) {
    await this.onRetrieve?.(id);
    return this.charges.get(id) ?? null;
  }

  async find(externalReference: string) {
    return [...this.charges.values()].filter(charge => charge.externalReference === externalReference);
  }

  async qr(id: string) {
    if (!this.charges.has(id)) throw new ProviderFailure('contract');
    return {
      copyPaste: 'SIMULADO-SEM-VALOR-' + id,
      imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };
  }

  async cancel(id: string) {
    this.cancelCalls++;
    this.beforeCancel?.(id);
    const charge = this.charges.get(id);
    if (charge?.status !== 'payable') return false;
    this.charges.set(id, { ...charge, status: 'cancelled' });
    return true;
  }

  receive(id: string, values: Partial<PaymentSnapshot> = {}) {
    const charge = this.charges.get(id);
    if (!charge) throw new Error('Cobrança sintética ausente.');
    this.charges.set(id, { ...charge, status: 'received', receiptRef: 'pix_' + stable(id),
      paidAt: new Date().toISOString(), netCents: Math.max(0, (values.amountCents ?? charge.amountCents) - 99), ...values });
  }

  async refund(id: string, request: { marker: string; amountCents: number }) {
    this.refundCalls++;
    if (this.failRefund === 'insufficient') throw new ProviderFailure('rejected');
    const entries = this.refundsByCharge.get(id) ?? [];
    this.refundsByCharge.set(id, [...entries, { ...request, reference: 'return_' + stable(request.marker), status: 'pending' }]);
    if (this.failRefund === 'after') throw new ProviderFailure('transport');
  }

  async refunds(id: string) { return this.refundsByCharge.get(id) ?? []; }
}
