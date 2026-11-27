import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Auth } from '../../../packages/foundation/src/index.js';

export const organizationRoute = z.object({ organizationId: z.uuid() });

export async function clinicScope(auth: Auth, origin: string, request: FastifyRequest, reply: FastifyReply) {
  if (request.method !== 'GET' && request.headers.origin !== origin) {
    await reply.code(403).send({ message: 'Origem inválida.' });
    return null;
  }
  const identity = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!identity?.user.emailVerified) {
    await reply.code(401).send({ message: 'Entre para continuar.' });
    return null;
  }
  const params = organizationRoute.safeParse(request.params);
  if (!params.success) {
    await reply.code(404).send({ message: 'Estabelecimento indisponível.' });
    return null;
  }
  return { actorId: identity.user.id, organizationId: params.data.organizationId };
}
