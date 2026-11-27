import type { FastifyInstance } from 'fastify';
import {
  createInsurancePlan, createInsuranceProvider, insuranceEligibilityInput, insurancePlanInput, insuranceProviderInput,
  readInsurance, saveInsuranceEligibility,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope } from './guards.js';

export function registerInsurance(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId/insurance';
  app.get(base, async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readInsurance(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/providers', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = insuranceProviderInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Informe o nome da operadora.' });
    return createInsuranceProvider(db, scope.actorId, scope.organizationId, parsed.data.name, req.id);
  });
  app.post(base + '/plans', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = insurancePlanInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira o nome e a operadora do plano.' });
    return createInsurancePlan(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
  app.put(base + '/eligibility', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const parsed = insuranceEligibilityInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ message: 'Confira o plano, o serviço, o valor e o profissional.' });
    return saveInsuranceEligibility(db, scope.actorId, scope.organizationId, parsed.data, req.id);
  });
}
