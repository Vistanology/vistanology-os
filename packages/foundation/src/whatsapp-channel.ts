import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError } from './access.js';
import type { Database } from './database.js';
import { openReception, readReception, receptionTurn } from './reception-engine.js';
import { type cloudEvents, CloudSendError, metaId, whatsappRecipient, type WhatsAppMessage } from './whatsapp-cloud.js';

const received = z.object({
  id: z.uuid(), contact: z.uuid(), conversation: z.uuid().nullable(), slug: z.string(), capability: z.string().nullable(),
  consent: z.enum(['unknown','opted_in','opted_out']),
});

function mac(secret: string, context: string, input: string) {
  return createHmac('sha256',secret).update(context + '\0').update(input).digest();
}

function identity(secret: string, sender: string) {
  return mac(secret,'whatsapp/sender/v1',sender).toString('hex');
}

function seal(secret: string, context: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',mac(secret,'whatsapp/seal/v1',context),iv);
  const ct = Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),ct]).toString('base64url');
}

function unseal(secret: string, context: string, encrypted: string) {
  const bytes = Buffer.from(encrypted,'base64url');
  const cipher = createDecipheriv('aes-256-gcm',mac(secret,'whatsapp/seal/v1',context),bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');
}

function consentAction(text: string) {
  const phrase = text.toLocaleLowerCase('pt-BR').trim();
  if (['parar','sair','stop','cancelar mensagens'].includes(phrase)) return 'opted_out';
  return ['aceito','aceito receber mensagens'].includes(phrase) ? 'opted_in' : 'unchanged';
}

type Event = ReturnType<typeof cloudEvents>[number];
export type WhatsAppEvent = Event;

async function ingest(db: Database, event: Event, input: Event['messages'][number], secret: string, allowLive: boolean) {
  const text = input.type === 'text' ? (input.text?.body.trim().slice(0,500) ?? '') : '';
  const preference = consentAction(text);
  const fingerprint = identity(secret,input.from);
  await db.transaction(async tx => {
    const { rows: [row] } = await tx.execute(sql`select vista_private.whatsapp_begin(${event.waba},${event.phone},${input.id},
      ${fingerprint},${seal(secret,fingerprint,input.from)},${input.timestamp.toISOString()},${preference},${allowLive}) as received`);
    if (!row?.received) return;
    const envelope = received.parse(row.received);
    if (envelope.consent === 'opted_out') return;
    if (envelope.consent === 'unknown' || preference === 'opted_in') {
      const message = envelope.consent === 'unknown'
        ? 'Sou a recepção virtual da clínica. Para receber mensagens sobre seu atendimento, responda ACEITO. Para interromper, envie PARAR.'
        : 'Preferência registrada. Diga o que precisa da recepção ou envie PARAR a qualquer momento.';
      await tx.execute(sql`select vista_private.whatsapp_complete(${envelope.id},null,null,'consent',${message})`);
      return;
    }
    let token = envelope.capability ? unseal(secret,envelope.contact,envelope.capability) : null;
    let conversation = envelope.conversation;
    const request = { key: envelope.id, secret, network: fingerprint, trace: envelope.id };
    const action = text ? { kind:'text' as const,text } : { kind:'handoff' as const };
    async function turn(chatToken: string) {
      return receptionTurn(tx,envelope.slug,chatToken,'whatsapp',action,request);
    }
    let result: Awaited<ReturnType<typeof turn>> | undefined;
    if (token) {
      try { result = await turn(token); } catch (error) {
        if (!(error instanceof AccessError)) throw error;
      }
    }
    if (!result) {
      const chat = await openReception(tx,envelope.slug,'whatsapp',secret);
      token = chat.token;
      conversation = chat.id;
      result = await turn(token);
    }
    if (!token || !conversation) return;
    let body = result.message;
    if (body && result.options?.length) {
      body += '\n' + result.options.map((option,index) => (index+1) + '. ' + option).join('\n');
    }
    if (body && result.input === 'date') body += ' Você pode dizer “amanhã” ou informar a data no formato dia/mês/ano.';
    if (body && result.input === 'cancel') body += ' Responda Confirmar cancelamento.';
    if (body && result.state === 'waiting_payment') {
      const view = await readReception(tx,envelope.slug,token,'whatsapp',secret,envelope.id);
      if (view.payment?.checkout) body += '\n' + view.payment.checkout.url;
      if (view.payment?.pix) body += '\nPix Copia e Cola: ' + view.payment.pix.copyPaste;
    }
    await tx.execute(sql`select vista_private.whatsapp_complete(${envelope.id},${conversation},${seal(secret,envelope.contact,token)},
      'virtual',${body.slice(0,4096)})`);
  });
}

export async function receiveWhatsApp(db: Database, events: ReturnType<typeof cloudEvents>, secret: string, allowLive = false) {
  for (const event of events) {
    for (const message of event.messages) await ingest(db,event,message,secret,allowLive);
    for (const status of event.statuses) {
      await db.execute(sql`select vista_private.whatsapp_delivery(${event.waba},${event.phone},${status.id},
        ${identity(secret,status.recipient_id)},${status.status},${status.timestamp.toISOString()},${allowLive})`);
    }
  }
}

const jobSchema = z.object({
  id: z.uuid(), lease: z.uuid(), phone: metaId, credentialRef: z.string(), sender: z.string(), fingerprint: z.string(),
  kind: z.enum(['consent','virtual','staff','template']), body: z.string(), language: z.string().nullable(),
  openWindow: z.boolean(), consent: z.boolean(),
});
export type WhatsAppWork = z.infer<typeof jobSchema>;

export type WhatsAppPilotScope = { waba:string;phone:string;credentialRef:string;pilotRecipient:string };
export type WhatsAppTransport = (to: string, message: WhatsAppMessage) => Promise<string>;

export async function assertWhatsAppPilot(db: Database, scope: Omit<WhatsAppPilotScope,'pilotRecipient'>) {
  const { rows:[row] } = await db.execute(sql`select vista_private.whatsapp_pilot_bound(${scope.waba},${scope.phone},${scope.credentialRef}) as allowed`);
  if (row?.allowed!==true) throw new Error('Vincule o número de teste ao ambiente sintético da Aline antes de iniciar o piloto.');
}

export async function processWhatsAppJob(db: Database, secret: string, resolve: (job: WhatsAppWork) => WhatsAppTransport,
  live = false, pilot?: WhatsAppPilotScope & { windowEnd?:number },
) {
  let claim = sql`select vista_private.whatsapp_claim(${live}) as job`;
  if (pilot) {
    const recipient = identity(secret,pilot.pilotRecipient);
    claim = pilot.windowEnd!==undefined
      ? sql`select vista_private.whatsapp_claim_wapi(${pilot.waba},${pilot.phone},${recipient},${new Date(pilot.windowEnd).toISOString()}) as job`
      : sql`select vista_private.whatsapp_claim_bound(${live},${pilot.waba},${pilot.phone},${pilot.credentialRef},${recipient}) as job`;
  }
  const { rows: [row] } = await db.execute(claim);
  if (!row?.job) return 'idle';
  const job = jobSchema.parse(row.job);
  let outcome: 'accepted' | 'retry' | 'unknown' | 'rejected';
  let providerId: string | null = null;
  try {
    const to = whatsappRecipient.parse(unseal(secret,job.fingerprint,job.sender));
    providerId = await resolve(job)(to, job.kind === 'template'
      ? { kind:'template',name:job.body,language:job.language ?? '',consent:job.consent }
      : { kind:'text',text:job.body,serviceWindow:job.openWindow });
    outcome = 'accepted';
  } catch (error) {
    outcome = error instanceof CloudSendError ? error.outcome : 'rejected';
  }
  const { rows: [saved] } = await db.execute(sql`select vista_private.whatsapp_finish(${job.id},${job.lease},${outcome},${providerId}) as saved`);
  return saved?.saved === true ? 'processed' : 'lease_lost';
}
