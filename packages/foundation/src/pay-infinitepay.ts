import { z } from 'zod';
import { monetaryCents, providerRef, ProviderFailure } from './pay-provider.js';

const base = 'https://api.checkout.infinitepay.io';
export const infinitePayAccount = z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/);
export const captureMethod = z.enum(['pix', 'credit_card']);
export const checkoutUrl = z.url().max(2048).refine(value => {
  const url = new URL(value);
  return url.origin === 'https://checkout.infinitepay.com.br' && !url.username && !url.password && url.pathname !== '/';
});
const callback = z.url().max(1024).refine(value => {
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
});
const verification = z.object({
  success: z.boolean(), paid: z.boolean().optional(), amount: monetaryCents.optional(),
  paid_amount: monetaryCents.optional(), installments: z.number().int().min(1).max(12).optional(),
  capture_method: captureMethod.optional(),
});
const capture = z.object({
  amount: monetaryCents, paid_amount: monetaryCents, installments: z.number().int().min(1).max(12),
  capture_method: captureMethod,
});
export const checkoutNotification = z.object({
  order_nsu: providerRef, invoice_slug: providerRef, transaction_nsu: providerRef,
});
export type CheckoutNotification = z.infer<typeof checkoutNotification>;
export type CheckoutCapture = z.infer<typeof capture>;

export const paymentCapabilities = {
  simulated: { presentation: 'pix', expiration: 'hold', cancellation: 'api', refund: 'api', webhook: 'simulated', environments: ['local'] },
  asaas: { presentation: 'pix', expiration: 'hold', cancellation: 'api', refund: 'api', webhook: 'token', environments: ['sandbox'] },
  manual_pix: { presentation: 'manual_pix', expiration: 'hold', cancellation: 'none', refund: 'external', webhook: 'none', environments: ['local'] },
  infinitepay: { presentation: 'hosted_checkout', expiration: 'link_deadline', cancellation: 'none', refund: 'external',
    webhook: 'unsigned', environments: ['local', 'production'], officialSandbox: false },
} as const;

function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ProviderFailure('contract');
  return result.data;
}

export function infinitePay(input: { account: string; apiKey: string; redirectUrl?: string; webhookUrl?: string }, http: typeof fetch) {
  const { account, apiKey, redirectUrl, webhookUrl } = input;
  if (!infinitePayAccount.safeParse(account).success || !/^inchk_\S{1,245}$/.test(apiKey)) throw new ProviderFailure('configuration');
  if (redirectUrl) validate(callback, redirectUrl);
  if (webhookUrl) validate(callback, webhookUrl);

  async function send(path: '/links' | '/payment_check', data: object) {
    let response: Response;
    try {
      response = await http(base + path, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { accept: 'application/json', 'content-type': 'application/json', 'X-Api-Key': apiKey },
        body: JSON.stringify(data),
      });
    } catch {
      throw new ProviderFailure('transport');
    }
    if (response.status === 401 || response.status === 403) throw new ProviderFailure('configuration');
    if (response.status === 400 || response.status === 422) throw new ProviderFailure('rejected');
    if (!response.ok) throw new ProviderFailure('transport');
    try { return await response.json() as unknown; } catch { throw new ProviderFailure('contract'); }
  }

  return {
    async create(order: string, amount: number, deadline: Date) {
      validate(providerRef, order);
      if (validate(monetaryCents, amount) < 100 || !(deadline.valueOf() > Date.now())) throw new ProviderFailure('rejected');
      const result = await send('/links', {
        handle: account, order_nsu: order, items: [{ description: 'Sinal de agendamento', quantity: 1, price: amount }],
        redirect_url: redirectUrl, webhook_url: webhookUrl,
        options: { single_payment: true, valid_until: deadline.toISOString(), payment_methods_enabled: ['credit_card', 'pix'],
          require_delivery_address: false },
      });
      return validate(z.object({ url: checkoutUrl }), result).url;
    },
    async verify(candidate: CheckoutNotification) {
      const parsed = validate(checkoutNotification, candidate);
      const result = validate(verification, await send('/payment_check', {
        handle: account, order_nsu: parsed.order_nsu, transaction_nsu: parsed.transaction_nsu, slug: parsed.invoice_slug,
      }));
      return result.success && result.paid ? validate(capture, result) : null;
    },
  };
}

export type HostedCheckout = ReturnType<typeof infinitePay>;
