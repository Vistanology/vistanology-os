import { sql } from 'drizzle-orm';
import { AccessError, setActor } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database } from './database.js';

export function platformAccess(db: Database, actor: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ allowed: boolean }>(sql`select vista_private.platform_access() as allowed`);
    return entry?.allowed === true;
  });
}

export async function platformSummary(db: Database, actor: string, search = '', selected: string | null = null) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`select vista_private.platform_summary_filtered(${search}, ${selected}) || jsonb_build_object('queue', vista_private.platform_queue_diagnostics()) as value`);
    if (!entry?.value) throw new AccessError('missing-permission');
    return entry.value;
  });
}

export async function platformOrganization(db: Database, actor: string, organization: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`select vista_private.platform_organization(${organization}) as value`);
    if (!entry?.value) throw new AccessError('unavailable');
    return entry.value;
  });
}

export async function createCommercialOrganization(db: Database, actor: string, data: Record<string, unknown>, correlation: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const request = JSON.stringify(data);
    const { rows: [entry] } = await tx.execute<{ id: string | null; permitted: boolean }>(sql`
      select vista_private.platform_create(${request}, ${correlation}) as id, vista_private.platform_access() as permitted`);
    if (!entry?.permitted) throw new AccessError('missing-permission');
    if (!entry.id) throw new ClinicConflict('Associe uma conta clínica verificada ao estabelecimento.');
    return { id: entry.id };
  });
}

export async function changeCommercialOrganization(
  db: Database, actor: string, organization: string, command: string, data: Record<string, unknown>, correlation: string,
) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ id: string | null; permitted: boolean }>(sql`
      select vista_private.platform_change(${organization}, ${command}, ${JSON.stringify(data)}, ${correlation}) as id,
        vista_private.platform_access() as permitted`);
    if (!entry?.permitted) throw new AccessError('missing-permission');
    if (!entry.id) throw new ClinicConflict('Confira o contrato, a vigência, os limites em uso e os dados informados.');
    return { id: entry.id };
  });
}

export function clinicSubscription(db: Database, actor: string, organization: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`
      select vista_private.clinic_commercial_summary(${organization}) as value`);
    if (!entry?.value) throw new AccessError('unavailable');
    return entry.value;
  });
}

export function createClinicSupport(db: Database, actor: string, organization: string, title: string, correlation: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ id: string | null }>(sql`
      select vista_private.clinic_support(${organization}, ${title}, ${correlation}) as id`);
    if (!entry?.id) throw new AccessError('unavailable');
    return { id: entry.id };
  });
}

export function recoveryExport(
  db: Database, actor: string, organization: string, dataset: string, after: string | null, correlation: string,
) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ value: { entries: unknown[]; next: string | null } | null }>(sql`
      select vista_private.clinic_recovery(${organization}, ${dataset}, ${after}, ${correlation}) as value`);
    if (!entry?.value) throw new AccessError('unavailable');
    return entry.value;
  });
}
