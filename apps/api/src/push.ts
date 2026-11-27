import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { changePushStatus, isPushProvider, readPushStatus } from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope } from './guards.js';

const subscription = z.strictObject({
  endpoint: z.url().max(2048).refine(isPushProvider).transform((value) => new URL(value).href),
  keys: z.strictObject({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/).transform((value) => value.replace(/=$/, '')),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/).transform((value) => value.replace(/=+$/, '')),
  }),
});

export function registerPush(app: FastifyInstance, db: Database, auth: Auth, origin: string, publicKey?: string) {
  const path = '/api/organizations/:organizationId/notices/push';
  app.get(path, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    if (!publicKey) return { configured: false, active: false };
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (session?.user.id !== scope.actorId) return reply.code(401).send({ message: 'Entre para continuar.' });
    const active = await readPushStatus(db, scope.actorId, scope.organizationId, session.session.id);
    return { configured: true, active, publicKey };
  });
  app.put(path, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    if (!publicKey) return reply.code(409).send({ message: 'Os avisos internos continuam disponíveis.' });
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (session?.user.id !== scope.actorId) return reply.code(401).send({ message: 'Entre para continuar.' });
    const input = z.strictObject({ subscription: subscription.nullable() }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'O provedor de avisos do dispositivo não é compatível.' });
    return changePushStatus(db, scope.actorId, scope.organizationId, session.session.id, input.data.subscription ?? undefined);
  });
}
