import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, setActor } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database } from './database.js';

const controlCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const controlStamp = z.iso.datetime({ offset: true });
export const controlSearch = z.strictObject({
  section: z.enum(['contracts', 'payments', 'support', 'audit']),
  page: z.number().int().min(1).max(100000).default(1),
  search: z.string().trim().max(120).default(''), organizationId: z.uuid().optional(),
});
const controlOverviewResult = z.object({
  capturedAt: controlStamp,
  organizations: z.object({ total: controlCount, active: controlCount, suspended: controlCount, closed: controlCount }),
  activeContracts: controlCount, openSupport: controlCount, administrativePaymentsCents: controlCount,
  products: z.array(z.object({ code: z.string(), name: z.string(), contracts: controlCount, enabledOrganizations: controlCount })),
  queue: z.object({ capturedAt: controlStamp, pending: controlCount, scheduled: controlCount, due: controlCount, leased: controlCount,
    retrying: controlCount, delayed: controlCount, failed: controlCount, completed: controlCount, inconsistent: controlCount,
    oldestDueAt: controlStamp.nullable(), oldestDueAgeSeconds: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
});
const controlPageResult = z.object({
  items: z.array(z.object({ id: z.uuid(), organizationId: z.uuid(), organizationName: z.string(), label: z.string(), product: z.string().nullable(),
    status: z.string(), at: controlStamp, amountCents: controlCount.nullable() })),
  pageInfo: z.object({ page: controlCount, pageSize: z.literal(50), matched: controlCount, hasNext: z.boolean() }),
});

export function platformControlOverview(db: Database, actor: string) {
  return db.transaction(async tx => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`select vista_private.platform_control_overview() as value`);
    if (!entry?.value) throw new AccessError('missing-permission');
    return controlOverviewResult.parse(entry.value);
  });
}

export function platformControlPage(db: Database, actor: string, filters: z.infer<typeof controlSearch>) {
  return db.transaction(async tx => {
    await setActor(tx, actor);
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`select vista_private.platform_control_page(${JSON.stringify(controlSearch.parse(filters))}) as value`);
    if (!entry?.value) throw new AccessError('missing-permission');
    return controlPageResult.parse(entry.value);
  });
}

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
