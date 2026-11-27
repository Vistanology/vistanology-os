import { randomUUID } from 'node:crypto';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database, Transaction } from './database.js';
import { parsePatientSheet } from './import-parser.js';
import type { importFormat } from './import-parser.js';
import { patientFields } from './patients.js';
import { auditEvents, outbox, patientImports, patients } from './schema.js';
import type { ImportMatrix } from './schema.js';

const index = z.number().int().min(0).max(63);
export const importMapping = z.strictObject({
  name: index, phone: index.nullable(), email: index.nullable(), externalCode: index.nullable(),
}).refine((mapping) => {
  const values = Object.values(mapping).filter((value) => value !== null);
  return new Set(values).size === values.length;
});
export const importConfirmation = z.strictObject({ mapping: importMapping, includeContactWarnings: z.boolean() });
export const patientImportEvent = 'patient.imported';
type Fields = z.infer<typeof patientFields>;
type Row = { number: number; state: 'valid' | 'invalid' | 'duplicate' | 'contact'; fields?: Fields; invalidFields?: string[] };

function mappedRow(matrix: ImportMatrix, mapping: z.infer<typeof importMapping>): Row[] {
  if (Object.values(mapping).some((column) => column !== null && column >= matrix.columns.length)) {
    throw new ClinicConflict('Mapeie apenas colunas existentes.');
  }
  return matrix.rows.map((row, index) => {
    const text = (column: number | null) => column === null ? '' : (row.cells[column] ?? '').trim();
    const number = index + 2;
    const name = text(mapping.name);
    const email = text(mapping.email);
    const externalCode = text(mapping.externalCode);
    if (row.invalidFormula || [name, email, externalCode].some((value) => /^[=+@-]/.test(value))) {
      return { number, state: 'invalid', invalidFields: ['fórmula ou expressão'] };
    }
    const parsed = patientFields.safeParse({ name, phone: text(mapping.phone), email, externalCode });
    if (!parsed.success) return { number, state: 'invalid', invalidFields: parsed.error.issues.map((issue) => String(issue.path[0])) };
    return { number, state: 'valid', fields: parsed.data };
  });
}

function populated(values: (string | null)[]) {
  return [...new Set(values.filter((value): value is string => !!value))];
}

async function review(tx: Transaction, organizationId: string, matrix: ImportMatrix, mapping: z.infer<typeof importMapping>) {
  const rows = mappedRow(matrix, mapping);
  const candidates = rows.flatMap((row) => row.fields ? [row.fields] : []);
  const phones = populated(candidates.map((entry) => entry.phone));
  const emails = populated(candidates.map((entry) => entry.email?.toLowerCase() ?? null));
  const codes = populated(candidates.map((entry) => entry.externalCode));
  const existing = phones.length || emails.length || codes.length
    ? await tx.select({ phone: patients.phone, email: patients.email, code: patients.externalCode }).from(patients)
      .where(and(eq(patients.organizationId, organizationId),
        or(inArray(patients.phone, phones), inArray(sql<string>`lower(${patients.email})`, emails), inArray(patients.externalCode, codes))))
    : [];
  const knownPhones = new Set(populated(existing.map((entry) => entry.phone)));
  const knownEmails = new Set(populated(existing.map((entry) => entry.email?.toLowerCase() ?? null)));
  const knownCodes = new Set(populated(existing.map((entry) => entry.code)));

  for (const row of rows) {
    const fields = row.fields;
    if (!fields) continue;
    if (fields.externalCode && knownCodes.has(fields.externalCode)) {
      row.state = 'duplicate';
      continue;
    }
    const email = fields.email?.toLowerCase();
    if ((fields.phone && knownPhones.has(fields.phone)) || (email && knownEmails.has(email))) row.state = 'contact';
    if (fields.externalCode) knownCodes.add(fields.externalCode);
    if (email) knownEmails.add(email);
    if (fields.phone) knownPhones.add(fields.phone);
  }
  return rows;
}

async function jobRecord(tx: Transaction, organizationId: string, jobId: string, lock: boolean) {
  const query = tx.select().from(patientImports).where(and(
    eq(patientImports.id, jobId), eq(patientImports.organizationId, organizationId),
  ));
  const [job] = await (lock ? query.for('update') : query);
  if (!job) throw new AccessError('unavailable');
  if (!job.result && (!job.matrix || job.expiresAt <= new Date())) throw new ClinicConflict('A prévia expirou. Envie o arquivo novamente.');
  return job;
}

export function stagePatientImport(
  db: Database, actorId: string, organizationId: string, buffer: Buffer, format: z.infer<typeof importFormat>,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientImport, async (tx) => {
    const matrix = await parsePatientSheet(buffer, format);
    const [job] = await tx.insert(patientImports)
      .values({ organizationId, createdBy: actorId, matrix, expiresAt: sql`statement_timestamp() + interval '30 minutes'` })
      .returning({ id: patientImports.id });
    if (!job) throw new Error('A prévia não foi gravada.');
    return { id: job.id, columns: matrix.columns, count: matrix.rows.length };
  });
}

export function previewPatientImport(
  db: Database, actorId: string, organizationId: string, jobId: string, mapping: z.infer<typeof importMapping>,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientImport, async (tx) => {
    const job = await jobRecord(tx, organizationId, jobId, false);
    if (!job.matrix) throw new ClinicConflict('A importação já foi concluída.');
    const rows = await review(tx, organizationId, job.matrix, mapping);
    return rows.map(({ number, state, fields, invalidFields }) => ({ number, state, name: fields?.name, invalidFields }));
  });
}

export function confirmPatientImport(
  db: Database, actorId: string, organizationId: string, jobId: string,
  input: z.infer<typeof importConfirmation>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.patientImport, async (tx, _org, grants) => {
    if (!grants.has(organizationPermissions.patientWrite)) throw new AccessError('missing-permission');
    const job = await jobRecord(tx, organizationId, jobId, true);
    if (job.result) return job.result;
    if (!job.matrix) throw new ClinicConflict('A prévia expirou.');
    const rows = await review(tx, organizationId, job.matrix, input.mapping);
    const toImport = rows.flatMap((row) => row.fields && (row.state === 'valid' || row.state === 'contact' && input.includeContactWarnings)
      ? [{ ...row.fields, organizationId, creationKey: randomUUID() }] : []);
    const inserted = toImport.length ? await tx.insert(patients).values(toImport).onConflictDoNothing().returning({ id: patients.id }) : [];
    const result = {
      imported: inserted.length,
      invalid: rows.filter((row) => row.state === 'invalid').length,
      duplicates: rows.filter((row) => row.state === 'duplicate').length + toImport.length - inserted.length,
      warnings: input.includeContactWarnings ? 0 : rows.filter((row) => row.state === 'contact').length,
    };
    await tx.update(patientImports).set({ result, matrix: null }).where(and(eq(patientImports.id, jobId), eq(patientImports.organizationId, organizationId)));
    await tx.insert(auditEvents).values({ organizationId, actorId, action: patientImportEvent, resourceId: jobId, correlationId });
    await tx.insert(outbox).values({ organizationId, type: patientImportEvent, resourceId: jobId, correlationId });
    return result;
  });
}

export function clearExpiredPatientImports(db: Database) {
  return db.execute(sql`select vista_private.clear_expired_patient_imports()`);
}
