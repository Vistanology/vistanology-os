import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createPatient, listPatients, patientCreate, patientUpdate, patientRecord, patientRecordSearch, readPatient, updatePatient,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

const params = organizationRoute.extend({ patientId: z.uuid() });
const query = z.object({ search: z.string().trim().max(100).default(''), sort: z.enum(['name', 'name-desc', 'recent']).default('name'), page: z.coerce.number().int().min(1).max(100000).default(1) });

export function registerPatients(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId/patients';
  app.get(base, (req, reply) => list(req, reply, req.query));
  app.post(base + '/search', (req, reply) => list(req, reply, req.body));
  async function list(req: Parameters<typeof clinicScope>[2], reply: Parameters<typeof clinicScope>[3], input: unknown) {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = query.safeParse(input);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira os filtros aplicados.' });
    return listPatients(db, scope.actorId, scope.organizationId, parsed.data.search, parsed.data.page, parsed.data.sort);
  }
  app.get(base + '/:patientId', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = params.safeParse(req.params);
    if (!parsed.success) return reply.code(404).send({ message: 'Paciente indisponível.' });
    return readPatient(db, scope.actorId, scope.organizationId, parsed.data.patientId);
  });
  app.post(base + '/:patientId/administrative/search', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = params.safeParse(req.params);
    const parsed = patientRecordSearch.safeParse(req.body);
    if (!route.success || !parsed.success) return reply.code(400).send({ message: 'Revise os filtros da ficha.' });
    return patientRecord(db, scope.actorId, scope.organizationId, route.data.patientId, parsed.data);
  });
  app.post(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = patientCreate.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Revise os dados do paciente.' });
    return createPatient(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.patch(base + '/:patientId', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const route = params.safeParse(req.params);
    if (!route.success) return reply.code(404).send({ message: 'Paciente indisponível.' });
    const parsed = patientUpdate.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Revise os dados do paciente.' });
    return updatePatient(db, scope.actorId, scope.organizationId, route.data.patientId, parsed.data, req.id);
  });
}
