import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { readTeam, saveTeamMember, saveTeamRole, teamMemberInput, teamRoleInput } from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

export function registerTeam(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId/team';
  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readTeam(db, scope.actorId, scope.organizationId);
  });
  app.put(base + '/roles', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = teamRoleInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira o nome e as permissões do cargo.' });
    return saveTeamRole(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.put(base + '/members/:memberId', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = organizationRoute.extend({ memberId: z.uuid() }).safeParse(req.params);
    const parsed = teamMemberInput.safeParse(req.body);
    if (!params.success || !parsed.success) return reply.code(400).send({ message: 'Confira o vínculo e selecione pelo menos um cargo.' });
    return saveTeamMember(db, scope.actorId, scope.organizationId, params.data.memberId, parsed.data, req.id);
  });
}
