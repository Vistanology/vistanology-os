import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const externalId = z.string().regex(/^[A-Za-z0-9_.:=+-]{1,256}$/);
export const metaId = z.string().regex(/^\d{5,32}$/);
export const senderNumber = z.string().regex(/^\d{7,15}$/);
const scopedUser = z.string().regex(/^[A-Z]{2}\.\d{7,32}$/);
export const whatsappRecipient = z.union([senderNumber,scopedUser]);
const timestamp = z.string().regex(/^\d{10}$/).transform(value => new Date(Number(value) * 1000));
export const deliveryState = z.enum(['sent','delivered','read','failed','deleted']);
const incoming = z.object({ id: externalId, from: senderNumber.optional(), from_user_id:scopedUser.optional(), timestamp,
  type: z.string().max(40),text:z.object({ body:z.string().max(4096) }).optional() })
  .transform(({from_user_id,from,...message}) => ({ ...message,from:from ?? from_user_id }))
  .pipe(z.object({ from:whatsappRecipient,id:externalId,timestamp:z.date(),type:z.string(),text:z.object({body:z.string()}).optional() }));
const delivery = z.object({ id:externalId,status:deliveryState,timestamp,recipient_id:senderNumber.optional(),recipient_user_id:scopedUser.optional() })
  .transform(({recipient_user_id,recipient_id,...status}) => ({ ...status,recipient_id:recipient_id ?? recipient_user_id }))
  .pipe(z.object({ recipient_id:whatsappRecipient,id:externalId,status:deliveryState,timestamp:z.date() }));
const envelope = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(z.object({ id: metaId, changes: z.array(z.object({ field: z.string(), value: z.unknown() })).max(30) })).max(20),
});
const content = z.object({
  metadata: z.object({ phone_number_id: metaId }), messages: z.array(incoming).max(50).default([]),
  statuses: z.array(delivery).max(50).default([]),
});
export const challengeQuery = z.object({
  'hub.mode': z.literal('subscribe'), 'hub.verify_token': z.string().max(256), 'hub.challenge': z.string().regex(/^\d{1,32}$/),
});

export function matchVerifyToken(expected: string, received: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(expected), digest(received));
}

export function signedByMeta(secret: string, payload: Buffer, header: unknown) {
  if (typeof header !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(header)) return false;
  return timingSafeEqual(createHmac('sha256',secret).update(payload).digest(),Buffer.from(header.slice(7),'hex'));
}

export function cloudEvents(payload: unknown) {
  return envelope.parse(payload).entry.flatMap(entry => entry.changes.flatMap(change => {
    if (change.field !== 'messages') return [];
    const value = content.parse(change.value);
    return [{ waba: entry.id, phone: value.metadata.phone_number_id, messages: value.messages, statuses: value.statuses }];
  }));
}

export const cloudCredentials = z.object({ graphVersion: z.string().regex(/^v\d{1,2}\.0$/),
  accessToken: z.string().min(32).max(2048).regex(/^\S+$/),
  templates: z.array(z.object({ name: z.string().regex(/^[a-z0-9_]{1,100}$/), language: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/) })).default([]),
});
export const webhookCredentials = z.object({
  appSecret: z.string().min(24).max(256), verifyToken: z.string().min(32).max(256),
});

export class CloudSendError extends Error {
  constructor(public readonly outcome: 'retry' | 'unknown' | 'rejected') { super(outcome); }
}

export type WhatsAppMessage =
  { kind: 'text'; text: string; serviceWindow: boolean }
  | { kind: 'template'; name: string; language: string; consent: boolean };

export function whatsAppCloud(settings: z.infer<typeof cloudCredentials>, phone: string, http: typeof fetch, allowedRecipient?: string) {
  const { graphVersion, accessToken, templates } = cloudCredentials.parse(settings);
  const endpoint = 'https://graph.facebook.com/' + graphVersion + '/' + metaId.parse(phone) + '/messages';
  return async (to: string, message: WhatsAppMessage) => {
    const recipient = whatsappRecipient.parse(to);
    if (allowedRecipient && recipient!==allowedRecipient) throw new CloudSendError('rejected');
    if (message.kind === 'text' && (!message.serviceWindow || !message.text.trim() || message.text.length > 4096)) {
      throw new CloudSendError('rejected');
    }
    if (message.kind === 'template' && (!message.consent ||
      !templates.some(item => item.name === message.name && item.language === message.language))) throw new CloudSendError('rejected');
    const data = message.kind === 'text' ? { type:'text',text:{ body:message.text,preview_url:false } }
      : { type:'template',template:{ name:message.name,language:{ code:message.language } } };
    let response: Response;
    try {
      response = await http(endpoint, { method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{ authorization:'Bearer ' + accessToken,'content-type':'application/json' },
        body:JSON.stringify({ messaging_product:'whatsapp',recipient_type:'individual',...(scopedUser.safeParse(recipient).success ? { recipient } : { to:recipient }),...data }),
      });
    } catch { throw new CloudSendError('unknown'); }
    if (response.status === 429) throw new CloudSendError('retry');
    if (response.status >= 500) throw new CloudSendError('unknown');
    if (!response.ok) throw new CloudSendError('rejected');
    try {
      return z.object({ messages: z.array(z.object({ id: externalId })).length(1) }).parse(await response.json()).messages[0]!.id;
    } catch { throw new CloudSendError('unknown'); }
  };
}
