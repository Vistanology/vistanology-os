import { createHash } from 'node:crypto';
import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database, Transaction } from './database.js';
import { financialDashboard, financeSearch } from './finance.js';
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
export const patientUpdate = patientFields.extend({ expectedVersion: z.string().regex(/^[a-f0-9]{64}$/) });
export const patientEvents = ['patient.created', 'patient.updated'] as const;

const selection = {
  id: patients.id, name: patients.name, phone: patients.phone, email: patients.email,
  externalCode: patients.externalCode, createdAt: patients.createdAt, updatedAt: patients.updatedAt,
};

function versioned<T extends { id: string; name: string; phone: string | null; email: string | null; externalCode: string | null; updatedAt: Date }>(organizationId: string, patient: T) {
  const version = createHash('sha256').update(JSON.stringify([
    organizationId, patient.id, patient.name, patient.phone, patient.email, patient.externalCode, patient.updatedAt.toISOString(),
  ])).digest('hex');
  return { ...patient, version };
}

export const patientRecordSearch = z.strictObject({
  section: z.enum(['profile', 'appointments', 'history', 'returns', 'insurance', 'finance']).default('profile'),
  period: z.enum(['all', 'upcoming', 'past']).default('all'),
  page: z.number().int().min(1).max(100000).default(1),
});

export async function patientRecord(db: Database, actorId: string, organizationId: string, patientId: string, input: z.infer<typeof patientRecordSearch>) {
  const record = await withOrganization(db, actorId, organizationId, organizationPermissions.patientRead, async (tx, org, grants) => {
    const [patient] = await tx.select(selection).from(patients).where(and(eq(patients.organizationId, organizationId), eq(patients.id, patientId)));
    if (!patient) throw new AccessError('unavailable');
    const canAgenda = grants.has(organizationPermissions.agendaManage);
    const canFinance = grants.has(organizationPermissions.financeRead);
    if (input.section === 'finance' ? !canFinance : input.section !== 'profile' && !canAgenda) throw new AccessError('missing-permission');
    const scope = sql`a.organization_id = ${organizationId} AND a.patient_id = ${patientId}`;
    const period = input.period === 'all' ? sql`true` : input.period === 'upcoming'
      ? sql`a.starts_at >= statement_timestamp()` : sql`a.starts_at < statement_timestamp()`;
    const pagination = sql`LIMIT 51 OFFSET ${(input.page - 1) * 50}`;
    const next = canAgenda && input.section === 'profile' ? await tx.execute<{ label: string; at: string; status: string }>(sql`
      SELECT a.service_label AS label, a.starts_at::text AS at, a.status::text AS status FROM appointment a
      WHERE ${scope} AND a.starts_at >= statement_timestamp() AND a.status IN ('confirmed', 'pending')
      ORDER BY a.starts_at, a.id LIMIT 1`) : null;
    type Row = { id: string; label: string; at: string; status: string; detail: string | null };
    let rows: Row[] = [];
    if (input.section === 'appointments') {
      ({ rows } = await tx.execute<Row>(sql`SELECT a.id, a.service_label AS label, a.starts_at::text AS at,
        a.status::text AS status, CASE WHEN a.insurance_plan_id IS NULL THEN 'Particular' ELSE 'Convênio' END AS detail
        FROM appointment a WHERE ${scope} AND ${period} ORDER BY a.starts_at DESC, a.id ${pagination}`));
    } else if (input.section === 'history') {
      ({ rows } = await tx.execute<Row>(sql`SELECT h.id, a.service_label AS label, h.recorded_at::text AS at,
        h.action AS status, h.actor_kind AS detail FROM appointment_history h JOIN appointment a
        ON a.organization_id = h.organization_id AND a.id = h.appointment_id
        WHERE ${scope} ORDER BY h.recorded_at DESC, h.id ${pagination}`));
    } else if (input.section === 'returns') {
      ({ rows } = await tx.execute<Row>(sql`SELECT r.id, a.service_label AS label, r.target_date::text AS at,
        CASE WHEN b.id IS NULL THEN 'A agendar' ELSE b.status::text END AS status,
        r.billing AS detail FROM return_request r JOIN appointment a
        ON a.organization_id = r.organization_id AND a.id = r.encounter_appointment_id
        LEFT JOIN appointment b ON b.organization_id = r.organization_id AND b.id = r.booked_appointment_id
        WHERE ${scope} ORDER BY r.target_date DESC, r.id ${pagination}`));
    } else if (input.section === 'insurance') {
      ({ rows } = await tx.execute<Row>(sql`SELECT p.id, v.name || ' · ' || p.name AS label,
        max(a.starts_at)::text AS at, count(*)::text || ' agendamento(s)' AS status,
        'Uso registrado; não comprova cobertura atual.'::text AS detail FROM appointment a
        JOIN insurance_plan p ON p.organization_id = a.organization_id AND p.id = a.insurance_plan_id
        JOIN insurance_provider v ON v.organization_id = p.organization_id AND v.id = p.provider_id
        WHERE ${scope} GROUP BY p.id, v.name, p.name ORDER BY max(a.starts_at) DESC, p.id ${pagination}`));
    }
    return { patient: versioned(organizationId, patient), organization: org.name, timeZone: org.timeZone,
      canAgenda, canFinance, nextAppointment: next?.rows[0] ?? null,
      items: rows.slice(0, 50), hasNext: rows.length > 50, page: input.page };
  });
  // The financial query independently rechecks finance access; patient scope is an exact UUID.
  const finance = input.section === 'finance' ? await financialDashboard(db, actorId, organizationId,
    financeSearch.parse({ patientId, page: input.page })) : null;
  return { ...record, finance };
}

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
      items: rows.slice(0, 50).map(row => versioned(organizationId, row)), hasNext: rows.length > 50, canEdit: grants.has(organizationPermissions.patientWrite),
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
    return versioned(organizationId, patient);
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
      if (existing) return versioned(organizationId, existing);
      throw new ClinicConflict('Já existe um paciente com esse identificador administrativo.');
    }
    await record(tx, organizationId, actorId, patient.id, correlationId, 'patient.created');
    return versioned(organizationId, patient);
  });
}

export function updatePatient(
  db: Database, actorId: string, organizationId: string, patientId: string, input: z.infer<typeof patientUpdate>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientWrite, async (tx) => {
    const scope = and(eq(patients.organizationId, organizationId), eq(patients.id, patientId));
    const [current] = await tx.select(selection).from(patients).where(scope).for('update');
    if (!current) throw new AccessError('unavailable');
    if (versioned(organizationId, current).version !== input.expectedVersion) {
      throw new ClinicConflict('Este cadastro foi alterado por outra pessoa. Consulte a versão atual e revise seu rascunho.', 'stale_patient');
    }
    const fields = { name: input.name, phone: input.phone, email: input.email, externalCode: input.externalCode };
    const [patient] = await tx.update(patients).set({ ...fields,
      updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
      ...(current.phone !== fields.phone ? { whatsappAllowed: false, whatsappPreferenceAt: null } : {}),
    }).where(and(
      scope, or(
        sql`${patients.name} IS DISTINCT FROM ${input.name}::text`,
        sql`${patients.phone} IS DISTINCT FROM ${input.phone}::text`,
        sql`${patients.email} IS DISTINCT FROM ${input.email}::text`,
        sql`${patients.externalCode} IS DISTINCT FROM ${input.externalCode}::text`,
      ),
    )).returning(selection);
    if (!patient) {
      return versioned(organizationId, current);
    }
    await record(tx, organizationId, actorId, patient.id, correlationId, 'patient.updated');
    return versioned(organizationId, patient);
  });
}
