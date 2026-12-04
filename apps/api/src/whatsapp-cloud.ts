import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import type { Database } from '../../../packages/foundation/src/database.js';
import { receiveWhatsApp } from '../../../packages/foundation/src/whatsapp-channel.js';
import {
  challengeQuery, cloudEvents, matchVerifyToken, signedByMeta, webhookCredentials,
} from '../../../packages/foundation/src/whatsapp-cloud.js';

type Credentials = z.infer<typeof webhookCredentials>;

export function registerWhatsApp(app: FastifyInstance, db: Database, secrets: Credentials, secret: string, allowLive = false,
  binding?: { waba:string; phone:string; recipient?:string },
) {
  const path = '/api/webhooks/whatsapp';
  const settings = webhookCredentials.parse(secrets);
  app.register(async scope => {
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser('application/json',{ parseAs:'buffer' },(_req,body,done) => done(null,body));
    scope.get(path, async (req,reply) => {
      const query = challengeQuery.safeParse(req.query);
      if (!query.success || !matchVerifyToken(settings.verifyToken,query.data['hub.verify_token'])) return reply.code(403).send();
      return reply.type('text/plain').send(query.data['hub.challenge']);
    });
    scope.post(path,{ bodyLimit:131_072 }, async (req,reply) => {
      if (!Buffer.isBuffer(req.body) || !signedByMeta(settings.appSecret,req.body,req.headers['x-hub-signature-256'])) {
        return reply.code(401).send();
      }
      let events: ReturnType<typeof cloudEvents>;
      try { events = cloudEvents(JSON.parse(req.body.toString('utf8')) as unknown); }
      catch { return reply.code(400).send(); }
      const scoped = allowLive ? events.filter(event => event.waba===binding?.waba && event.phone===binding.phone) : events;
      if (allowLive && binding?.recipient) for (const event of scoped) {
        event.messages = event.messages.filter(message => message.from===binding.recipient);
        event.statuses = event.statuses.filter(status => status.recipient_id===binding.recipient);
      }
      await receiveWhatsApp(db,scoped,secret,allowLive);
      return reply.code(200).send({ accepted:true });
    });
  });
}
