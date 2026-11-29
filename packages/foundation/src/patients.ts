import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database, Transaction } from './database.js';
import { auditEvents, outbox, patients } from './schema.js';

const phoneNumber = z.string().trim().max(35).regex(/^\+?[\d ()-]+$/).refine((raw) => {
  const digits = raw.replace(/\D/g, '');
  return raw.startsWith('+') || digits.length === 10 || digits.length === 11;
}).transform((raw) => {
  const digits = raw.replace(/\D/g, '');
  return raw.startsWith('+') ? '+' + digits : '+55' + digits;
}).pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/));

export const patientFields = z.strictObject({
  name: z.string().trim().min(2).max(140),
  phone: z.union([z.null(), z.literal('').transform(() => null), phoneNumber]),
  email: z.union([z.null(), z.literal('').transform(() => null), z.email().max(254)]),
  externalCode: z.string().trim().max(40).nullable().transform((value) => value || null),
});
export const patientCreate = patientFields.extend({ creationKey: z.uuid() });
export const patientEvents = ['patient.created', 'patient.updated'] as const;
type Fields = z.infer<typeof patientFields>;

const selection = {
  id: patients.id, name: patients.name, phone: patients.phone, email: patients.email,
  externalCode: patients.externalCode, createdAt: patients.createdAt, updatedAt: patients.updatedAt,
};

async function record(
  tx: Transaction, organizationId: string, actorId: string, resourceId: string, correlationId: string, event: typeof patientEvents[number],
) {
  await tx.insert(auditEvents).values({ organizationId, actorId, action: event, resourceId, correlationId });
  await tx.insert(outbox).values({ organizationId, type: event, resourceId, correlationId });
}

export function listPatients(db: Database, actorId: string, organizationId: string, search: string, page: number, sort: 'name' | 'name-desc' | 'recent' = 'name') {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientRead, async (tx, _org, grants) => {
    const digits = search.replace(/\D/g, '');
    const rows = await tx.select(selection).from(patients).where(and(
      eq(patients.organizationId, organizationId),
      search ? or(
        sql`position(lower(${search}) in lower(${patients.name})) > 0`,
        sql`position(${search} in ${patients.externalCode}) > 0`,
        sql`position(lower(${search}) in lower(${patients.email})) > 0`,
        digits.length >= 3 ? sql`position(${digits} in regexp_replace(${patients.phone}, '[^0-9]', '', 'g')) > 0` : undefined,
      ) : undefined,
    )).orderBy(sort === 'recent' ? desc(patients.createdAt) : sort === 'name-desc' ? desc(patients.name) : asc(patients.name), patients.id).limit(51).offset((page - 1) * 50);
    return {
      items: rows.slice(0, 50), hasNext: rows.length > 50, canEdit: grants.has(organizationPermissions.patientWrite),
      canImport: grants.has(organizationPermissions.patientImport),
    };
  });
}

export function readPatient(db: Database, actorId: string, organizationId: string, id: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientRead, async (tx) => {
    const [patient] = await tx.select(selection).from(patients).where(and(
      eq(patients.organizationId, organizationId), eq(patients.id, id),
    ));
    if (!patient) throw new AccessError('unavailable');
    return patient;
  });
}

export function createPatient(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof patientCreate>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientWrite, async (tx) => {
    const [patient] = await tx.insert(patients).values({ organizationId, ...input }).onConflictDoNothing().returning(selection);
    if (!patient) {
      const [existing] = await tx.select(selection).from(patients).where(and(
        eq(patients.organizationId, organizationId), eq(patients.creationKey, input.creationKey),
      ));
      if (existing) return existing;
      throw new ClinicConflict('Já existe um paciente com esse identificador administrativo.');
    }
    await record(tx, organizationId, actorId, patient.id, correlationId, 'patient.created');
    return patient;
  });
}

export function updatePatient(
  db: Database, actorId: string, organizationId: string, patientId: string, input: Fields, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientWrite, async (tx) => {
    const scope = and(eq(patients.organizationId, organizationId), eq(patients.id, patientId));
    const [patient] = await tx.update(patients).set({ ...input, updatedAt: new Date() }).where(and(
      scope, or(
        sql`${patients.name} IS DISTINCT FROM ${input.name}::text`,
        sql`${patients.phone} IS DISTINCT FROM ${input.phone}::text`,
        sql`${patients.email} IS DISTINCT FROM ${input.email}::text`,
        sql`${patients.externalCode} IS DISTINCT FROM ${input.externalCode}::text`,
      ),
    )).returning(selection);
    if (!patient) {
      const [existing] = await tx.select(selection).from(patients).where(scope);
      if (!existing) throw new AccessError('unavailable');
      return existing;
    }
    await record(tx, organizationId, actorId, patient.id, correlationId, 'patient.updated');
    return patient;
  });
}
