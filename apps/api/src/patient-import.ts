import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  confirmPatientImport, importConfirmation, importFormat, importMapping, importSize, previewPatientImport, stagePatientImport,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';

export function registerPatientImport(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: importSize },
    (_request, payload, done) => done(null, payload));

  const base = '/api/organizations/:organizationId/patients/imports';
  const route = organizationRoute.extend({ id: z.uuid() });
  app.post(base, { bodyLimit: importSize }, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = z.object({ format: importFormat }).safeParse(req.query);
    if (!parsed.success || !Buffer.isBuffer(req.body)) return reply.code(400).send({ message: 'Envie um arquivo CSV ou XLSX.' });
    return stagePatientImport(db, scope.actorId, scope.organizationId, req.body, parsed.data.format);
  });
  app.post(base + '/:id/preview', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = route.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Prévia indisponível.' });
    const parsed = importMapping.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Cada campo precisa de uma coluna distinta.' });
    return previewPatientImport(db, scope.actorId, scope.organizationId, params.data.id, parsed.data);
  });
  app.post(base + '/:id/confirm', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = route.safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Prévia indisponível.' });
    const parsed = importConfirmation.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira o mapeamento da importação.' });
    return confirmPatientImport(db, scope.actorId, scope.organizationId, params.data.id, parsed.data, req.id);
  });
}
