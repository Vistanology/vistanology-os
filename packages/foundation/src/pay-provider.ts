import { z } from 'zod';

export const providerRef = z.string().regex(/^[A-Za-z0-9_.:-]{1,140}$/);
export const monetaryCents = z.number().int().positive().max(2_147_483_647);
export const pixInstructions = z.object({
  copyPaste: z.string().min(1).max(4096),
  imageBase64: z.string().min(1).max(160_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  expiresAt: z.iso.datetime(),
});
export const paymentSnapshot = z.object({
  id: providerRef,
  externalReference: providerRef,
  method: z.string().max(48),
  currency: z.string().max(8),
  amountCents: monetaryCents,
  netCents: z.number().int().nonnegative().max(2_147_483_647).nullable(),
  status: z.enum(['payable', 'settling', 'received', 'cancelled', 'expired', 'refunding', 'refunded', 'unknown']),
  receiptRef: providerRef.nullable(),
  paidAt: z.iso.datetime().nullable(),
  paidDate: z.iso.date().nullable(),
}).refine((charge) => charge.netCents === null || charge.netCents <= charge.amountCents);
export const refundSnapshot = z.object({
  marker: providerRef.nullable(),
  reference: providerRef.nullable(),
  amountCents: monetaryCents,
  status: z.enum(['pending', 'done', 'failed']),
});
export const paymentEvent = z.object({
  id: providerRef,
  event: z.string().regex(/^PAYMENT_[A-Z_]{1,80}$/),
  payment: z.object({ id: providerRef }),
});

export type PaymentSnapshot = z.infer<typeof paymentSnapshot>;
export type RefundSnapshot = z.infer<typeof refundSnapshot>;
export type PixInstructions = z.infer<typeof pixInstructions>;

export type PaymentProvider = {
  account(): Promise<string>;
  create(input: { externalReference: string; amountCents: number; holdDeadline: Date }): Promise<PaymentSnapshot>;
  retrieve(id: string): Promise<PaymentSnapshot | null>;
  find(externalReference: string): Promise<PaymentSnapshot[]>;
  qr(id: string): Promise<PixInstructions>;
  cancel(id: string): Promise<boolean>;
  refund(id: string, request: { marker: string; amountCents: number }): Promise<void>;
  refunds(id: string): Promise<RefundSnapshot[]>;
};

export class ProviderFailure extends Error {
  constructor(public readonly code: 'transport' | 'rejected' | 'configuration' | 'contract') {
    super(code);
  }
}
