import { z } from 'zod';
import { CloudSendError, senderNumber, type WhatsAppMessage } from './whatsapp-cloud.js';
import type { WhatsAppEvent } from './whatsapp-channel.js';

export const wapiInstanceId = z.string().regex(/^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$/);
export const wapiToken = z.string().regex(/^[A-Za-z0-9_-]{24,128}$/);
export const wapiLid = z.string().regex(/^\d{5,23}@lid$/);
export const wapiWebhookPath = '/api/webhooks/wapi';
export const wapiCredentialRef = 'wapi-experimental';
export const wapiBodyLimit = 65_536;
const id = z.string().regex(/^[A-Za-z0-9_.:=+-]{1,256}$/);
const address = z.string().regex(/^[A-Za-z0-9_.:@+-]{1,80}$/);
const moment = z.number().int().min(1_000_000_000).max(9_999_999_999);
const connected = z.object({
  instanceId:wapiInstanceId,connected:z.boolean(),planType:z.enum(['LITE','PRO']).optional().catch(undefined),
});
const instance = connected.extend({
  connectedPhone:senderNumber.optional().catch(undefined),isTrial:z.boolean().optional(),
  webhookReceivedUrl:z.string().optional(),webhookDeliveryUrl:z.string().optional(),webhookStatusUrl:z.string().optional(),
  webhookConnectedUrl:z.string().optional(),webhookDisconnectedUrl:z.string().optional(),
});
const device = z.object({ connectedPhone:senderNumber,isBusiness:z.boolean().optional() });
const accepted = z.object({ instanceId:wapiInstanceId,messageId:id,insertedId:id });
export type WapiCredentials = { instanceId:string;token:string };
export type WapiPilot = WapiCredentials & { connectedNumber:string;pilotRecipient:string;pilotLid?:string; windowEnd:number };

export function wapiBinding(profile: Pick<WapiPilot,'instanceId'|'connectedNumber'>) {
  return { waba:'wapi:'+wapiInstanceId.parse(profile.instanceId),phone:senderNumber.parse(profile.connectedNumber),credentialRef:wapiCredentialRef };
}

function endpoint(path: string, instanceId: string) {
  const url = new URL(path,'https://api.w-api.app');
  url.searchParams.set('instanceId',wapiInstanceId.parse(instanceId));
  return url;
}

function request(profile: WapiCredentials, path: string, http: typeof fetch, message?: { phone:string;message:string }) {
  return http(endpoint(path,profile.instanceId),{
    method:message ? 'POST' : 'GET', redirect:'error',signal:AbortSignal.timeout(6000),
    headers:{ authorization:'Bearer '+profile.token,...(message ? {'content-type':'application/json'} : {}) },
    body:message ? JSON.stringify(message) : undefined,
  });
}

async function read<T>(profile: WapiCredentials, path: string, http: typeof fetch, schema: z.ZodType<T>) {
  try {
    const response = await request(profile,path,http);
    if (!response.ok) { await response.body?.cancel().catch(() => {}); return { status:response.status }; }
    const parsed = schema.safeParse(await response.json());
    return { status:response.status,value:parsed.success ? parsed.data : undefined };
  } catch { return { status:0 }; }
}

export async function inspectWapi(profile: WapiCredentials & { connectedNumber?:string }, http: typeof fetch) {
  const [status,metadata] = await Promise.all([
    read(profile,'/v1/instance/status-instance',http,connected),read(profile,'/v1/instance/fetch-instance',http,instance),
  ]);
  const verified = status.value?.instanceId===profile.instanceId && metadata.value?.instanceId===profile.instanceId;
  const online = verified && status.value?.connected===true && metadata.value?.connected===true;
  const handset = online ? await read(profile,'/v1/instance/device',http,device) : undefined;
  const phone = metadata.value?.connectedPhone;
  const confirmed = online && phone!==undefined && handset?.value?.connectedPhone===phone;
  return {
    authentication:verified ? 'verified' : 'unverified', http:{ status:status.status,instance:metadata.status,device:handset?.status },
    connected:verified && status.value?.connected===metadata.value?.connected ? online : undefined,
    numberConfirmed:confirmed, numberLastFour:confirmed ? phone.slice(-4) : undefined, businessDevice:handset?.value?.isBusiness,
    dedicatedNumberMatches:confirmed && profile.connectedNumber!==undefined ? phone===profile.connectedNumber : undefined,
    plan:status.value?.instanceId===profile.instanceId ? status.value.planType : undefined,
    trial:verified ? metadata.value?.isTrial : undefined,
    webhooks:verified ? {
      received:!!metadata.value?.webhookReceivedUrl, delivery:!!metadata.value?.webhookDeliveryUrl,
      status:!!metadata.value?.webhookStatusUrl, connected:!!metadata.value?.webhookConnectedUrl,
      disconnected:!!metadata.value?.webhookDisconnectedUrl,
    } : undefined,
  };
}

const base = z.object({ event:z.string().max(80),instanceId:wapiInstanceId,moment });
const message = base.extend({
  connectedPhone:senderNumber,isGroup:z.boolean(),messageId:id,fromMe:z.boolean(),
  fromApi:z.boolean().optional(),chat:z.object({ id:address }),
  sender:z.object({ id:address,senderLid:wapiLid.optional().catch(undefined) }),
});
const textEvent = message.extend({ msgContent:z.object({
  conversation:z.string().max(4096).optional(),
  extendedTextMessage:z.object({ text:z.string().max(4096) }).optional(),
}) });

export function wapiEvent(payload: unknown, pilot: WapiPilot, now = Date.now()):
  { events:WhatsAppEvent[]; disconnected?:boolean } {
  const envelope = base.parse(payload);
  if (envelope.instanceId!==pilot.instanceId || now>=pilot.windowEnd ||
    envelope.moment*1000<Math.max(pilot.windowEnd-900_000,now-300_000) || envelope.moment*1000>now+30_000) return { events:[] };
  if (envelope.event==='webhookDisconnected') {
    const value = z.object({ disconnected:z.literal(true) }).parse(payload);
    return { events:[],disconnected:value.disconnected };
  }
  if (envelope.event!=='webhookReceived' && envelope.event!=='webhookDelivery') return { events:[] };
  const data = message.parse(payload);
  if (data.connectedPhone!==pilot.connectedNumber || data.isGroup) return { events:[] };
  const isRecipient = (value: string) => value===pilot.pilotRecipient || value===pilot.pilotLid;
  const senderRelevant = isRecipient(data.sender.id);
  const chatRelevant = isRecipient(data.chat.id) || (data.sender.id===pilot.pilotRecipient && data.chat.id===data.sender.senderLid);
  const event: WhatsAppEvent = { ...wapiBinding(pilot),messages:[],statuses:[] };
  const timestamp = new Date(data.moment*1000);
  if (data.event==='webhookReceived') {
    if (data.fromMe || data.fromApi || !senderRelevant || !chatRelevant) return { events:[] };
    const content = textEvent.parse(payload).msgContent;
    const body = (content.conversation ?? content.extendedTextMessage?.text)?.trim();
    if (body) event.messages.push({ from:pilot.pilotRecipient,id:data.messageId,timestamp,type:'text',text:{body} });
    else return { events:[] };
  } else {
    if (data.fromApi!==true || (!chatRelevant && !(senderRelevant && data.chat.id===pilot.connectedNumber))) return { events:[] };
    event.statuses.push({ id:data.messageId,recipient_id:pilot.pilotRecipient,status:'sent',timestamp });
  }
  return { events:[event] };
}

export function wapiTransport(profile: WapiPilot, http: typeof fetch, now = Date.now,
  active: () => boolean = () => true, stop: () => void = () => {}) {
  let halted = false;
  return async (to: string, message: WhatsAppMessage) => {
    if (halted || !active() || now()>=profile.windowEnd || to!==profile.pilotRecipient ||
      message.kind!=='text' || !message.serviceWindow || !message.text.trim() || message.text.length>4096) {
      throw new CloudSendError('rejected');
    }
    const current = await read(profile,'/v1/instance/fetch-instance',http,instance);
    if (!current.value || current.value.instanceId!==profile.instanceId ||
      !current.value.connected || current.value.connectedPhone!==profile.connectedNumber) {
      halted = true;
      stop();
      throw new CloudSendError('rejected');
    }
    if (!active() || now()>=profile.windowEnd) throw new CloudSendError('rejected');
    try {
      const response = await request(profile,'/v1/message/send-text',http,{ phone:profile.pilotLid ?? to,message:message.text });
      if (response.status===401 || response.status===403 || response.status===429) { halted = true; stop(); }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new CloudSendError(response.status>=500 || response.status===408 ? 'unknown' : 'rejected');
      }
      const result = accepted.safeParse(await response.json());
      if (!result.success || result.data.instanceId!==profile.instanceId) throw new CloudSendError('unknown');
      return result.data.messageId;
    } catch (error) {
      if (error instanceof CloudSendError) throw error;
      throw new CloudSendError('unknown');
    }
  };
}
