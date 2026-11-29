import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  bookReturn, checkInOrRecordAbsence, completeEncounter, encounterFinish, readReturns, receptionForDay,
  noticeUpdates, recipientUpdates, returnBooking, startEncounter,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

export function registerReception(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId/reception';
  const byId = organizationRoute.extend({ id: z.uuid() });

  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const query = z.object({ day: z.iso.date().optional(), own: z.literal('1').optional() }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ message: 'Informe a data da recepção.' });
    return receptionForDay(db, scope.actorId, scope.organizationId, query.data.day, query.data.own === '1');
  });
  app.post(base + '/:id/arrival', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    const input = z.strictObject({ absence: z.boolean().default(false) }).safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira o registro de recepção.' });
    return checkInOrRecordAbsence(db, scope.actorId, scope.organizationId, params.data.id, input.data.absence, req.id);
  });
  app.post(base + '/:id/start', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Agendamento indisponível.' });
    return startEncounter(db, scope.actorId, scope.organizationId, params.data.id, req.id);
  });
  app.post(base + '/:id/complete', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    const input = encounterFinish.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira os dados do retorno.' });
    return completeEncounter(db, scope.actorId, scope.organizationId, params.data.id, input.data.return, req.id);
  });
  app.get(base + '/returns', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readReturns(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/returns/:id/book', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = byId.safeParse(req.params);
    const input = returnBooking.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira o agendamento do retorno.' });
    return bookReturn(db, scope.actorId, scope.organizationId, params.data.id, input.data, req.id);
  });
  app.get(base + '/notices', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return recipientUpdates(db, scope.actorId, scope.organizationId);
  });
  app.get(base + '/stream', async (req, reply) => {
    if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
      return reply.code(403).send({ message: 'Origem inválida.' });
    }
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const initial = await recipientUpdates(db, scope.actorId, scope.organizationId);
    let seen = new Set(initial.map((notice) => notice.id));
    let announced = new Set((await noticeUpdates(db, scope.actorId, scope.organizationId)).map((notice) => notice.id));
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const socket = reply.raw;
    socket.on('close', () => { closed = true; if (timer) clearTimeout(timer); });
    reply.hijack();
    socket.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no',
      'Referrer-Policy': 'no-referrer',
    });
    socket.write(': connected\n\n');
    const flush = async () => {
      if (closed) return;
      try {
        const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
        if (session?.user.id !== scope.actorId || !session.user.emailVerified || Date.now() - started > 300_000) { socket.end(); return; }
        const updates = await recipientUpdates(db, scope.actorId, scope.organizationId);
        const notices = await noticeUpdates(db, scope.actorId, scope.organizationId);
        if (closed) return;
        const fresh = notices.filter((entry) => !announced.has(entry.id)).reverse();
        announced = new Set(notices.map((notice) => notice.id));
        const unread = updates.filter((entry) => !seen.has(entry.id)).reverse();
        seen = new Set(updates.map((entry) => entry.id));
        if (unread.length) socket.write('event: reception\ndata: ' + JSON.stringify(unread.map(({ id, event }) => ({ id, event }))) + '\n\n');
        if (fresh.length) socket.write('event: notices\ndata: ' + JSON.stringify(fresh) + '\n\n');
        if (!unread.length && !fresh.length) socket.write(': keepalive\n\n');
        timer = setTimeout(() => void flush(), 2500);
      } catch {
        if (!closed) socket.end();
      }
    };
    timer = setTimeout(() => void flush(), 2500);
  });
}
