import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import {
  acceptInvitation, findSessionToken, invitationRole, issueInvitation, listAccountSessions, listInvitations, listInvitationHistory,
  personalAgenda, readPersonalHub, readPersonalNotices, readPreferences, savePreferences,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';

const profile = z.strictObject({ name: z.string().trim().min(2).max(120) });
const preferences = z.strictObject({
  timeZone: z.string().max(64).refine((timeZone) => {
    try {
      new Intl.DateTimeFormat('pt-BR', { timeZone });
      return true;
    } catch {
      return false;
    }
  }),
});
const params = z.object({ id: z.uuid() });
const invite = z.strictObject({ email: z.email().max(254), role: invitationRole });

function identity(user: { id: string; name: string; email: string }) {
  return { id: user.id, name: user.name, email: user.email };
}

export function registerAccount(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    if (request.method !== 'GET' && request.headers.origin !== origin) {
      await reply.code(403).send({ message: 'Origem inválida.' });
      return null;
    }
    const headers = fromNodeHeaders(request.headers);
    const session = await auth.api.getSession({ headers });
    if (!session?.user.emailVerified) {
      await reply.code(401).send({ message: 'Entre para continuar.' });
      return null;
    }
    return { ...session, headers };
  }

  app.get('/api/account', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    return { user: identity(self.user), preferences: await readPreferences(db, self.user.id) };
  });

  app.get('/api/account/agenda', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (self) return personalAgenda(db, self.user.id);
  });

  app.get('/api/account/hub', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (self) return readPersonalHub(db, self.user.id);
  });

  app.get('/api/account/notices', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    const query = z.strictObject({ category: z.enum(['reception', 'agenda', 'schedule', 'chat', 'finance', 'reports', 'commercial']).optional(),
      organizationId: z.uuid().optional(), page: z.coerce.number().int().min(1).max(100000).default(1) }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ message: 'Confira os filtros das notificações.' });
    return readPersonalNotices(db, self.user.id, query.data.category ?? null, query.data.organizationId ?? null, query.data.page);
  });

  app.patch('/api/account/profile', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    const body = profile.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: 'Informe um nome com 2 a 120 caracteres.' });
    await auth.api.updateUser({ headers: self.headers, body: { name: body.data.name } });
    return { user: identity({ ...self.user, name: body.data.name }) };
  });

  app.patch('/api/account/preferences', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    const body = preferences.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: 'Escolha um fuso horário válido.' });
    return savePreferences(db, self.user.id, body.data.timeZone);
  });

  app.get('/api/account/sessions', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    return listAccountSessions(db, self.user.id, self.session.id);
  });

  app.delete('/api/account/sessions/:id', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    const values = params.safeParse(request.params);
    if (!values.success) return reply.code(404).send({ message: 'Sessão indisponível.' });
    if (values.data.id === self.session.id) return reply.code(409).send({ message: 'Use a ação Sair para encerrar a sessão atual.' });
    const token = await findSessionToken(db, self.user.id, values.data.id);
    if (!token) return reply.code(404).send({ message: 'Sessão indisponível.' });
    await auth.api.revokeSession({ headers: self.headers, body: { token } });
    return { revoked: true };
  });

  app.get('/api/account/invitations', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    return listInvitations(db, self.user.id);
  });

  app.get('/api/account/invitations/history', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (self) return listInvitationHistory(db, self.user.id);
  });

  app.post('/api/account/invitations/:id/accept', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    const values = params.safeParse(request.params);
    if (!values.success) return reply.code(404).send({ message: 'Convite indisponível.' });
    return acceptInvitation(db, self.user.id, values.data.id, request.id);
  });

  app.post('/api/organizations/:id/invitations', async (request, reply) => {
    const self = await authenticate(request, reply);
    if (!self) return;
    const values = params.safeParse(request.params);
    if (!values.success) return reply.code(404).send({ message: 'O estabelecimento está indisponível.' });
    const body = invite.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: 'Informe um e-mail válido e um cargo permitido.' });
    return issueInvitation(db, self.user.id, values.data.id, body.data, request.id);
  });
}
