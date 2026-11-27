import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  createSpecialty, decideScheduleChange, onboardingStep, readClinic, readScheduleChanges, requestScheduleChange,
  saveOnboarding, saveService, scheduleChangeInput, serviceInput, specialtyName,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';

const route = z.object({ organizationId: z.uuid() });
const serviceRoute = route.extend({ serviceId: z.uuid() });

export function registerClinic(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  async function identify(request: FastifyRequest, reply: FastifyReply) {
    if (request.method !== 'GET' && request.headers.origin !== origin) {
      await reply.code(403).send({ message: 'Origem inválida.' });
      return null;
    }
    const identity = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!identity?.user.emailVerified) {
      await reply.code(401).send({ message: 'Entre para continuar.' });
      return null;
    }
    const params = route.safeParse(request.params);
    if (!params.success) {
      await reply.code(404).send({ message: 'Estabelecimento indisponível.' });
      return null;
    }
    return { actorId: identity.user.id, organizationId: params.data.organizationId };
  }

  const base = '/api/organizations/:organizationId/clinic';
  app.get(base, async (request, reply) => {
    const scope = await identify(request, reply);
    if (scope) return readClinic(db, scope.actorId, scope.organizationId);
  });

  app.patch(base + '/onboarding', async (request, reply) => {
    const scope = await identify(request, reply);
    if (!scope) return;
    const input = onboardingStep.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira os dados da etapa.' });
    return saveOnboarding(db, scope.actorId, scope.organizationId, input.data, request.id);
  });

  app.post(base + '/specialties', async (request, reply) => {
    const scope = await identify(request, reply);
    if (!scope) return;
    const input = z.strictObject({ name: specialtyName }).safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: 'Informe o nome da especialidade.' });
    return createSpecialty(db, scope.actorId, scope.organizationId, input.data.name, request.id);
  });

  app.post(base + '/services', async (request, reply) => {
    const scope = await identify(request, reply);
    if (!scope) return;
    const input = serviceInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira a especialidade e a duração do serviço.' });
    return saveService(db, scope.actorId, scope.organizationId, input.data, request.id);
  });

  app.patch(base + '/services/:serviceId', async (request, reply) => {
    const scope = await identify(request, reply);
    if (!scope) return;
    const params = serviceRoute.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ message: 'Serviço indisponível.' });
    const input = serviceInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira a especialidade e a duração do serviço.' });
    return saveService(db, scope.actorId, scope.organizationId, input.data, request.id, params.data.serviceId);
  });

  app.get(base + '/schedule-changes', async (request, reply) => {
    const scope = await identify(request, reply);
    if (scope) return readScheduleChanges(db, scope.actorId, scope.organizationId);
  });

  app.post(base + '/schedule-changes', async (request, reply) => {
    const scope = await identify(request, reply);
    if (!scope) return;
    const input = scheduleChangeInput.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira dia, horário e motivo da alteração.' });
    return requestScheduleChange(db, scope.actorId, scope.organizationId, input.data, request.id);
  });

  app.patch(base + '/schedule-changes/:changeId', async (request, reply) => {
    const scope = await identify(request, reply);
    if (!scope) return;
    const params = route.extend({ changeId: z.uuid() }).safeParse(request.params);
    if (!params.success) return reply.code(404).send({ message: 'Solicitação indisponível.' });
    const input = z.strictObject({ decision: z.enum(['approved', 'rejected']) }).safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: 'Informe a decisão.' });
    return decideScheduleChange(db, scope.actorId, scope.organizationId, params.data.changeId, input.data.decision, request.id);
  });
}
