import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import {
  changeCommercialOrganization, clinicSubscription, commercialFeatures, createClinicSupport,
  createCommercialOrganization, platformAccess, platformOrganization, platformSummary, recoveryExport,
  controlSearch, platformControlOverview, platformControlPage,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

const category = z.enum(['autonomo', 'autonomo_plus', 'clinica_pequena', 'clinica_media', 'clinica_grande']);
const cents = z.number().int().min(0).max(100_000_000);
const product = z.string().regex(/^vista-[a-z]+$/).max(30);
const org = z.strictObject({
  name: z.string().trim().min(2).max(120), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(3).max(60),
  ownerEmail: z.email().max(254), category, timeZone: z.string().max(64).refine((value) => {
    try { return Boolean(new Intl.DateTimeFormat('pt-BR', { timeZone: value })); }
    catch { return false; }
  }),
});
const shortNote = z.string().trim().max(180).nullable();
const command = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('organization'), status: z.enum(['active', 'suspended', 'closed']), category }),
  z.strictObject({ type: z.literal('limits'), users: z.number().int().min(1).max(10000).nullable(),
    professionals: z.number().int().min(1).max(10000).nullable() }),
  z.strictObject({ type: z.literal('feature'), name: z.enum(commercialFeatures), enabled: z.boolean() }),
  z.strictObject({
    type: z.literal('contract'), contractId: z.uuid().nullable(), product, status: z.enum(['active', 'suspended', 'ended']),
    enabled: z.boolean(), startsAt: z.iso.datetime(), endsAt: z.iso.datetime().nullable(),
    implementationCents: cents, monthlyCents: cents, discountCents: cents, notes: shortNote,
  }),
  z.strictObject({
    type: z.literal('payment'), contractId: z.uuid(), product, amountCents: cents.min(1), kind: z.enum(['setup', 'monthly', 'extra']),
    effectiveDate: z.iso.date(), reference: shortNote, key: z.uuid(),
  }),
  z.strictObject({ type: z.literal('support'), ticketId: z.uuid() }),
]);

export function registerPlatform(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  async function identity(req: FastifyRequest, reply: FastifyReply) {
    if (req.method !== 'GET' && req.headers.origin !== origin) {
      await reply.code(403).send({ message: 'Origem inválida.' });
      return null;
    }
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session?.user.emailVerified) {
      await reply.code(401).send({ message: 'Entre para continuar.' });
      return null;
    }
    return session.user.id;
  }

  app.get('/api/platform/access', async (req, reply) => {
    const actor = await identity(req, reply);
    if (actor) return { allowed: await platformAccess(db, actor) };
  });
  app.get('/api/platform/control', async (req, reply) => {
    const actor = await identity(req, reply);
    if (actor) return platformControlOverview(db, actor);
  });
  app.post('/api/platform/control/search', async (req, reply) => {
    const actor = await identity(req, reply);
    if (!actor) return;
    const input = controlSearch.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira os filtros administrativos.' });
    return platformControlPage(db, actor, input.data);
  });
  app.get('/api/platform', async (req, reply) => {
    const actor = await identity(req, reply);
    if (!actor) return;
    const query = z.strictObject({ search: z.string().trim().max(120).default(''), selected: z.uuid().optional() }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ message: 'Confira a busca do estabelecimento.' });
    return platformSummary(db, actor, query.data.search, query.data.selected ?? null);
  });
  app.post('/api/platform/organizations', async (req, reply) => {
    const actor = await identity(req, reply);
    if (!actor) return;
    const input = org.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira os dados e a conta proprietária.' });
    return createCommercialOrganization(db, actor, input.data, req.id);
  });
  app.get('/api/platform/organizations/:organizationId', async (req, reply) => {
    const actor = await identity(req, reply);
    if (!actor) return;
    const params = organizationRoute.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Estabelecimento indisponível.' });
    return platformOrganization(db, actor, params.data.organizationId);
  });
  app.post('/api/platform/organizations/:organizationId', async (req, reply) => {
    const actor = await identity(req, reply);
    if (!actor) return;
    const params = organizationRoute.safeParse(req.params);
    const input = command.safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira a alteração comercial.' });
    const { type, ...body } = input.data;
    if (input.data.type === 'contract') {
      const value = input.data;
      if ((value.endsAt && Date.parse(value.endsAt) <= Date.parse(value.startsAt)) || value.discountCents > value.monthlyCents) {
        return reply.code(400).send({ message: 'Confira a vigência e o valor do desconto.' });
      }
    }
    if (input.data.type === 'limits' && input.data.users !== null && input.data.professionals !== null
      && input.data.professionals > input.data.users) return reply.code(400).send({ message: 'O limite de profissionais deve caber no total de usuários.' });
    return changeCommercialOrganization(db, actor, params.data.organizationId, type, body, req.id);
  });

  const base = '/api/organizations/:organizationId/subscription';
  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return clinicSubscription(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/support', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.strictObject({ title: z.string().trim().min(8).max(180) }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Informe um assunto administrativo com pelo menos oito caracteres.' });
    return createClinicSupport(db, scope.actorId, scope.organizationId, input.data.title, req.id);
  });
  app.get(base + '/export', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.object({ dataset: z.enum(['patients', 'appointments', 'finance']), after: z.uuid().optional() }).safeParse(req.query);
    if (!input.success) return reply.code(400).send({ message: 'Selecione os dados para recuperação.' });
    const data = await recoveryExport(db, scope.actorId, scope.organizationId, input.data.dataset, input.data.after ?? null, req.id);
    return reply.header('Content-Disposition', 'attachment; filename="vista-saude-' + input.data.dataset + '.json"').send(data);
  });
}
