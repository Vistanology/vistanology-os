import type { FastifyInstance } from 'fastify';
import type { Database } from '../../../packages/foundation/src/database.js';
import { receiveWhatsApp } from '../../../packages/foundation/src/whatsapp-channel.js';
import { matchVerifyToken } from '../../../packages/foundation/src/whatsapp-cloud.js';
import { wapiBodyLimit,wapiEvent,wapiWebhookPath,type WapiPilot } from '../../../packages/foundation/src/wapi.js';

export type WapiIngress = WapiPilot & { webhookSecret:string;dataSecret:string;active:() => boolean;stop:() => void };

export function registerWapi(app: FastifyInstance, db: Database, pilot: WapiIngress) {
  app.post(wapiWebhookPath,{ bodyLimit:wapiBodyLimit,onRequest:async (req,reply) => {
    const secret = req.headers['x-vista-wapi-gateway'];
    if (typeof secret!=='string' || !matchVerifyToken(pilot.webhookSecret,secret)) return reply.code(401).send();
    if (!pilot.active()) return reply.code(403).send();
  } },async (req,reply) => {
    let outcome: ReturnType<typeof wapiEvent>;
    try { outcome = wapiEvent(req.body,pilot); }
    catch { return reply.code(400).send(); }
    if (outcome.disconnected) pilot.stop();
    if (outcome.events.length && pilot.active()) await receiveWhatsApp(db,outcome.events,pilot.dataSecret,true);
    return reply.code(200).send({ accepted:true });
  });
}
