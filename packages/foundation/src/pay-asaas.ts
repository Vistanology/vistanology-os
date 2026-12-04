import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  monetaryCents, paymentSnapshot, pixInstructions, providerRef, ProviderFailure, refundSnapshot,
} from './pay-provider.js';
import type { PaymentProvider, PaymentSnapshot } from './pay-provider.js';

const sandbox = 'https://api-sandbox.asaas.com/v3';
const money = z.union([z.number(), z.string()]).transform(String);
const list = z.object({ data: z.array(z.unknown()).max(100), hasMore: z.boolean().optional() });
const emptyRefundList = z.object({ data: z.null(), totalCount: z.literal(0), hasMore: z.literal(false) });
const accountItem = z.object({ id: providerRef.optional(), walletId: providerRef.optional() });
const payment = z.object({
  id: providerRef, externalReference: providerRef, billingType: z.string(), value: money,
  netValue: money.nullish(), status: z.string(), deleted: z.boolean().optional(),
  pixTransaction: providerRef.nullish(), paymentDate: z.string().nullish(),
});
const refund = z.object({
  status: z.enum(['PENDING', 'AWAITING_CRITICAL_ACTION_AUTHORIZATION', 'DONE', 'CANCELLED']), value: money, description: z.string().max(500).nullish(),
  transactionReceiptUrl: z.string().max(2048).nullish(),
});
const saoPaulo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });

function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ProviderFailure('contract');
  return parsed.data;
}

function cents(value: string) {
  const parts = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(value);
  if (!parts) throw new ProviderFailure('contract');
  return Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
}

function providerTime(value: string): string {
  // Asaas dates without offsets use the Brazil business clock.
  const time = value.includes('T') ? value : value.replace(' ', 'T');
  const dated = /(?:Z|[+-]\d{2}:?\d{2})$/.test(time) ? time : time + '-03:00';
  const date = new Date(dated);
  if (!Number.isFinite(date.valueOf())) throw new ProviderFailure('contract');
  return date.toISOString();
}

function paymentData(input: unknown): PaymentSnapshot {
  const p = validate(payment, input);
  const states: Record<string, PaymentSnapshot['status']> = {
    PENDING: 'payable', CONFIRMED: 'settling', RECEIVED: 'received', OVERDUE: 'expired',
    REFUND_REQUESTED: 'refunding', REFUND_IN_PROGRESS: 'refunding', REFUNDED: 'refunded',
  };
  const dateOnly = p.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(p.paymentDate);
  return validate(paymentSnapshot, {
    id: p.id, externalReference: p.externalReference, method: p.billingType, currency: 'BRL',
    amountCents: cents(p.value), netCents: p.netValue == null ? null : cents(p.netValue),
    status: p.deleted ? 'cancelled' : states[p.status] ?? 'unknown', receiptRef: p.pixTransaction ?? null,
    paidDate: dateOnly ? p.paymentDate : null, paidAt: p.paymentDate && !dateOnly ? providerTime(p.paymentDate) : null,
  });
}

function decimal(centsAmount: number) {
  const value = validate(monetaryCents, centsAmount);
  return Math.floor(value / 100) + '.' + String(value % 100).padStart(2, '0');
}

export function asaasSandbox(apiKey: string, customerRef: string, http: typeof fetch = fetch): PaymentProvider {
  if (!apiKey.startsWith('$aact_hmlg_') || !/^cus_[A-Za-z0-9]+$/.test(customerRef)) throw new ProviderFailure('configuration');

  async function send(method: string, pathname: string, data?: string, allowMissing = false): Promise<unknown> {
    let response: Response;
    try {
      response = await http(sandbox + pathname, {
        method, redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { accept: 'application/json', 'content-type': 'application/json', 'User-Agent': 'Vistanology-VistaPay/0.1', access_token: apiKey },
        body: data,
      });
    } catch {
      throw new ProviderFailure('transport');
    }
    if (response.status === 404 && allowMissing) return null;
    if (response.status === 401 || response.status === 403) throw new ProviderFailure('configuration');
    if (response.status === 400 && method === 'POST') throw new ProviderFailure('rejected');
    if (!response.ok) throw new ProviderFailure('transport');
    try { return await response.json() as unknown; } catch { throw new ProviderFailure('contract'); }
  }

  const path = (id: string) => '/payments/' + encodeURIComponent(validate(providerRef, id));
  return {
    async account() {
      const data = await send('GET', '/wallets/');
      const direct = accountItem.safeParse(data);
      const id = direct.success && (direct.data.walletId ?? direct.data.id);
      if (id) return id;
      const entries = validate(list, data).data;
      const wallet = entries.length === 1 ? validate(accountItem, entries[0]) : undefined;
      const account = wallet?.walletId ?? wallet?.id;
      if (!account) throw new ProviderFailure('contract');
      return account;
    },
    async create(input) {
      const body = JSON.stringify({ customer: customerRef, billingType: 'PIX',
        dueDate: saoPaulo.format(input.holdDeadline), externalReference: input.externalReference });
      const number = decimal(input.amountCents);
      return paymentData(await send('POST', '/payments', body.slice(0, -1) + ',"value":' + number + '}'));
    },
    async retrieve(id) {
      const result = await send('GET', path(id), undefined, true);
      return result === null ? null : paymentData(result);
    },
    async find(externalReference) {
      const query = new URLSearchParams({ externalReference, limit: '2' });
      const result = validate(list, await send('GET', '/payments?' + query));
      if (result.hasMore && result.data.length < 2) throw new ProviderFailure('contract');
      const matches = result.data.map(paymentData);
      if (matches.some((charge) => charge.externalReference !== externalReference)) throw new ProviderFailure('contract');
      return matches;
    },
    async qr(id) {
      const shape = z.object({ encodedImage: z.string(), payload: z.string(), expirationDate: z.string() });
      const dto = validate(shape, await send('GET', path(id) + '/pixQrCode'));
      return validate(pixInstructions, { imageBase64: dto.encodedImage, copyPaste: dto.payload, expiresAt: providerTime(dto.expirationDate) });
    },
    async cancel(id) {
      const result = await send('DELETE', path(id), undefined, true);
      if (result === null) return false;
      const cancellation = validate(z.object({ id: providerRef, deleted: z.boolean() }), result);
      return cancellation.id === id && cancellation.deleted;
    },
    async refund(id, request) {
      const marker = validate(providerRef, request.marker);
      await send('POST', path(id) + '/refund', '{"value":' + decimal(request.amountCents) + ',"description":' + JSON.stringify(marker) + '}');
    },
    async refunds(id) {
      const data = await send('GET', path(id) + '/refunds');
      const entries = Array.isArray(data) ? data as unknown[] : emptyRefundList.safeParse(data).success ? [] : validate(list, data).data;
      if (entries.length > 100) throw new ProviderFailure('contract');
      return entries.map(entry => {
        const item = validate(refund, entry);
        const marker = item.description && /^vista-pay-[0-9a-f-]{36}$/.test(item.description) ? item.description : null;
        const reference = marker ?? (item.transactionReceiptUrl
          ? createHash('sha256').update(item.transactionReceiptUrl).digest('hex') : null);
        return validate(refundSnapshot, { marker, reference, amountCents: cents(item.value),
          status: ({ PENDING: 'pending', AWAITING_CRITICAL_ACTION_AUTHORIZATION: 'pending', DONE: 'done', CANCELLED: 'failed' } as const)[item.status] });
      });
    },
  };
}
