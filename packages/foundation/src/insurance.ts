import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import type { Database, Transaction } from './database.js';
import { auditEvents, insuranceEligibility, insurancePlans, insuranceProviders, outbox, professionalServices, services } from './schema.js';

const name = z.string().trim().min(2).max(120);
export const insuranceProviderInput = z.strictObject({ name });
export const insurancePlanInput = z.strictObject({ name, providerId: z.uuid() });
export const insuranceEligibilityInput = z.strictObject({
  planId: z.uuid(), serviceId: z.uuid(), professionalId: z.uuid(),
  amountCents: z.number().int().min(0).max(10_000_000), expectedDays: z.number().int().min(0).max(365),
  authorizationRequired: z.boolean(), active: z.boolean(),
});
export const insuranceEvents = ['insurance.provider.saved', 'insurance.plan.saved', 'insurance.eligibility.saved'] as const;

function canonical(value: string) {
  return value.normalize('NFC').toLocaleLowerCase('pt-BR');
}

async function record(
  tx: Transaction, organizationId: string, actorId: string, resourceId: string, correlationId: string,
  event: typeof insuranceEvents[number],
) {
  await tx.insert(auditEvents).values({ organizationId, actorId, action: event, resourceId, correlationId });
  await tx.insert(outbox).values({ organizationId, type: event, resourceId, correlationId });
}

export async function acceptedPlans(tx: Transaction, organizationId: string) {
  return tx.select({ id: insurancePlans.id, name: insurancePlans.name, provider: insuranceProviders.name })
    .from(insurancePlans)
    .innerJoin(insuranceProviders, and(eq(insuranceProviders.organizationId, insurancePlans.organizationId),
      eq(insuranceProviders.id, insurancePlans.providerId), eq(insuranceProviders.active, true)))
    .where(and(eq(insurancePlans.organizationId, organizationId), eq(insurancePlans.active, true)))
    .orderBy(insuranceProviders.name, insurancePlans.name);
}

export async function insuranceTerms(tx: Transaction, organizationId: string, planId: string, serviceId: string, professionalId: string) {
  const [terms] = await tx.select({
    amountCents: insuranceEligibility.amountCents, expectedDays: insuranceEligibility.expectedDays,
    authorizationRequired: insuranceEligibility.authorizationRequired,
  }).from(insuranceEligibility)
    .innerJoin(insurancePlans, and(eq(insurancePlans.organizationId, insuranceEligibility.organizationId),
      eq(insurancePlans.id, insuranceEligibility.planId), eq(insurancePlans.active, true)))
    .innerJoin(insuranceProviders, and(eq(insuranceProviders.organizationId, insurancePlans.organizationId),
      eq(insuranceProviders.id, insurancePlans.providerId), eq(insuranceProviders.active, true)))
    .where(and(eq(insuranceEligibility.organizationId, organizationId), eq(insuranceEligibility.planId, planId),
      eq(insuranceEligibility.serviceId, serviceId), eq(insuranceEligibility.professionalId, professionalId),
      eq(insuranceEligibility.active, true)));
  return terms;
}

export function readInsurance(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    const providers = await tx.select({ id: insuranceProviders.id, name: insuranceProviders.name }).from(insuranceProviders)
      .where(eq(insuranceProviders.organizationId, organizationId)).orderBy(insuranceProviders.name);
    const plans = await acceptedPlans(tx, organizationId);
    const rules = await tx.select().from(insuranceEligibility).where(eq(insuranceEligibility.organizationId, organizationId));
    const serviceRows = await tx.select({ id: services.id, name: services.name }).from(services)
      .where(eq(services.organizationId, organizationId)).orderBy(services.name);
    const profiles = await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`);
    const links = await tx.select({ serviceId: professionalServices.serviceId, professionalId: professionalServices.professionalId })
      .from(professionalServices).where(and(eq(professionalServices.organizationId, organizationId), eq(professionalServices.active, true)));
    return { providers, plans, rules, services: serviceRows, professionals: profiles.rows, links };
  });
}

export function createInsuranceProvider(db: Database, actorId: string, organizationId: string, name: string, correlationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    const key = canonical(name);
    const selection = { id: insuranceProviders.id, name: insuranceProviders.name };
    const [created] = await tx.insert(insuranceProviders).values({ organizationId, name, key })
      .onConflictDoNothing().returning(selection);
    if (created) {
      await record(tx, organizationId, actorId, created.id, correlationId, 'insurance.provider.saved');
      return created;
    }
    const [existing] = await tx.select(selection).from(insuranceProviders)
      .where(and(eq(insuranceProviders.organizationId, organizationId), eq(insuranceProviders.key, key)));
    if (!existing) throw new AccessError('unavailable');
    return existing;
  });
}

export function createInsurancePlan(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof insurancePlanInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    const [provider] = await tx.select({ id: insuranceProviders.id }).from(insuranceProviders)
      .where(and(eq(insuranceProviders.organizationId, organizationId), eq(insuranceProviders.id, input.providerId)));
    if (!provider) throw new AccessError('unavailable');
    const key = canonical(input.name);
    const selection = { id: insurancePlans.id, name: insurancePlans.name };
    const [created] = await tx.insert(insurancePlans).values({ organizationId, ...input, key })
      .onConflictDoNothing().returning(selection);
    if (created) {
      await record(tx, organizationId, actorId, created.id, correlationId, 'insurance.plan.saved');
      return created;
    }
    const [existing] = await tx.select(selection).from(insurancePlans)
      .where(and(eq(insurancePlans.organizationId, organizationId), eq(insurancePlans.providerId, input.providerId), eq(insurancePlans.key, key)));
    if (!existing) throw new AccessError('unavailable');
    return existing;
  });
}

export function saveInsuranceEligibility(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof insuranceEligibilityInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    const plan = (await acceptedPlans(tx, organizationId)).find((candidate) => candidate.id === input.planId);
    const [link] = await tx.select({ active: professionalServices.active }).from(professionalServices).where(and(
      eq(professionalServices.organizationId, organizationId), eq(professionalServices.professionalId, input.professionalId),
      eq(professionalServices.serviceId, input.serviceId),
    ));
    if (!plan || !link?.active) throw new AccessError('unavailable');
    await tx.insert(insuranceEligibility).values({ organizationId, ...input }).onConflictDoUpdate({
      target: [insuranceEligibility.organizationId, insuranceEligibility.planId, insuranceEligibility.professionalId, insuranceEligibility.serviceId],
      set: { amountCents: input.amountCents, expectedDays: input.expectedDays, authorizationRequired: input.authorizationRequired, active: input.active },
    });
    await record(tx, organizationId, actorId, input.planId, correlationId, 'insurance.eligibility.saved');
    return { saved: true };
  });
}
