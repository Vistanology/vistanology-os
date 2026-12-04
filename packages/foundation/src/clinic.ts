import { and, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import type { Database, Transaction } from './database.js';
import type { onboardingStep, serviceInput } from './clinic-contracts.js';
import { auditEvents, clinicSettings, memberships, outbox, professionalProfiles, services, specialties, teamPlan } from './schema.js';

export const clinicEvents = ['clinic.onboarding.updated', 'clinic.specialty.created', 'clinic.service.saved'] as const;
type ClinicEvent = typeof clinicEvents[number];
export class ClinicConflict extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

function normalized(name: string) {
  return name.trim().normalize('NFC').toLocaleLowerCase('pt-BR');
}

async function record(
  tx: Transaction, actorId: string, organizationId: string, resourceId: string, correlationId: string, event: ClinicEvent,
) {
  await tx.insert(auditEvents).values({ organizationId, actorId, action: event, resourceId, correlationId });
  await tx.insert(outbox).values({ organizationId, type: event, resourceId, correlationId });
}

async function ensureSpecialty(tx: Transaction, organizationId: string, name: string) {
  const key = normalized(name);
  const [created] = await tx.insert(specialties).values({ organizationId, name, key }).onConflictDoNothing()
    .returning({ id: specialties.id, name: specialties.name });
  if (created) return { ...created, created: true };

  const [existing] = await tx.select({ id: specialties.id, name: specialties.name }).from(specialties).where(and(
    eq(specialties.organizationId, organizationId), eq(specialties.key, key),
  ));
  if (!existing) throw new Error('A especialidade não foi gravada.');
  return { ...existing, created: false };
}

export function readClinic(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.view, async (tx, organization, grants) => {
    const canConfigure = grants.has(organizationPermissions.configureClinic);
    const { rows: [options] } = await tx.execute<{ chat: boolean; web: boolean; queue: boolean }>(sql`
      select vista_private.feature_enabled(${organizationId}, 'staff-chat') as chat,
        vista_private.feature_enabled(${organizationId}, 'public-booking') as web,
        vista_private.feature_enabled(${organizationId}, 'waiting-list') as queue`);
    const [settings] = await tx.select().from(clinicSettings).where(eq(clinicSettings.organizationId, organizationId));
    const catalog = await tx.select({ id: specialties.id, name: specialties.name }).from(specialties)
      .where(eq(specialties.organizationId, organizationId)).orderBy(specialties.name);
    const procedures = await tx.select({
      id: services.id, name: services.name, specialtyId: services.specialtyId,
      durationMinutes: services.durationMinutes, active: services.active,
      priceCents: services.priceCents,
    }).from(services).where(eq(services.organizationId, organizationId)).orderBy(services.name);
    const staff = grants.has(organizationPermissions.viewProfessionals)
      ? await tx.execute(sql`select * from vista_private.clinic_professionals(${organizationId})`)
      : null;

    const canSeeReception = grants.has(organizationPermissions.receptionView);
    const today = canSeeReception || grants.has(organizationPermissions.encounterOwn)
      ? await tx.execute<{ expected: number; waiting: number; active: number; completed: number }>(sql`
        select count(*) filter (where stage in ('expected','pending','payment_hold'))::int as expected,
          count(*) filter (where stage = 'waiting')::int as waiting,
          count(*) filter (where stage = 'in_service')::int as active,
          count(*) filter (where stage = 'completed')::int as completed
        from vista_private.reception_rows(${organizationId},(statement_timestamp() at time zone ${organization.timeZone})::date)
      `) : null;

    return {
      today: today?.rows[0] ? { ...today.rows[0], own: !canSeeReception } : null,
      organization: { id: organization.id, name: organization.name, timeZone: organization.timeZone },
      canConfigure,
      canManageTeam: grants.has(organizationPermissions.teamManage),
      canManageSettings: canConfigure && grants.has(organizationPermissions.rename),
      accentColor: settings?.accentColor ?? null,
      logoImage: settings?.logoImage ?? null,
      canAccessSchedule: grants.has(organizationPermissions.scheduleRequest) || grants.has(organizationPermissions.scheduleReview),
      canViewPatients: grants.has(organizationPermissions.patientRead),
      canUseAgenda: grants.has(organizationPermissions.agendaManage),
      canAttend: grants.has(organizationPermissions.encounterOwn),
      canUseReception: grants.has(organizationPermissions.receptionView) || grants.has(organizationPermissions.encounterOwn),
      canUseFinance: grants.has(organizationPermissions.financeRead),
      canUseChat: grants.has(organizationPermissions.chatUse) && (options?.chat ?? false),
      canEnableOnline: canConfigure && (options?.web ?? false),
      canUseWaitlist: grants.has(organizationPermissions.agendaManage) && (options?.queue ?? false),
      canUseReports: grants.has(organizationPermissions.reportRead),
      canUseAudit: grants.has(organizationPermissions.auditRead),
      configured: settings?.step === 7,
      setup: canConfigure ? (settings ?? { step: 1 }) : null,
      specialties: catalog,
      services: procedures.map((item) => ({ ...item, priceCents: canConfigure || grants.has(organizationPermissions.financeRead) ? item.priceCents : null })),
      professionals: staff ? z.array(z.object({ id: z.uuid(), name: z.string() })).parse(staff.rows) : null,
    };
  });
}

export function saveOnboarding(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof onboardingStep>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId},0))`);
    await tx.insert(clinicSettings).values({ organizationId }).onConflictDoNothing();
    const [settings] = await tx.select().from(clinicSettings).where(eq(clinicSettings.organizationId, organizationId)).for('update');
    if (!settings) throw new Error('A configuração inicial não foi encontrada.');
    if (input.step < settings.step) return { step: settings.step };
    if (input.step > settings.step) throw new ClinicConflict('Conclua a etapa anterior antes de prosseguir.');

    const next = input.step + 1;
    const values: Partial<typeof clinicSettings.$inferInsert> = { step: next };
    switch (input.step) {
      case 1:
        values.contactEmail = input.email || null;
        values.contactPhone = input.phone;
        values.address = input.address;
        break;
      case 2:
        for (const specialty of input.specialties) await ensureSpecialty(tx, organizationId, specialty);
        break;
      case 3: {
        values.ownerPractices = input.ownerPractices;
        if (input.ownerPractices) {
          const [membership] = await tx.select({ id: memberships.id }).from(memberships).where(and(
            eq(memberships.organizationId, organizationId), eq(memberships.userId, actorId),
          ));
          if (!membership) throw new AccessError('unavailable');
          await tx.insert(professionalProfiles).values({ organizationId, membershipId: membership.id }).onConflictDoNothing();
        }
        break;
      }
      case 4: {
        for (const role of ['reception', 'professional', 'manager', 'assistant'] as const) {
          const positions = input.team[role];
          await tx.insert(teamPlan).values({ organizationId, role, positions })
            .onConflictDoUpdate({ target: [teamPlan.organizationId, teamPlan.role], set: { positions } });
        }
        break;
      }
      case 5:
        values.careMode = input.careMode;
        break;
      case 6:
        values.approval = input.approval;
        values.scheduleChanges = input.scheduleChanges;
        values.opensAt = input.opensAt;
        values.closesAt = input.closesAt;
        values.completedAt = new Date();
        break;
    }
    await tx.update(clinicSettings).set(values).where(eq(clinicSettings.organizationId, organizationId));
    await record(tx, actorId, organizationId, organizationId, correlationId, 'clinic.onboarding.updated');
    return { step: next };
  });
}

export function createSpecialty(db: Database, actorId: string, organizationId: string, name: string, correlationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    const item = await ensureSpecialty(tx, organizationId, name);
    if (item.created) await record(tx, actorId, organizationId, item.id, correlationId, 'clinic.specialty.created');
    return { id: item.id, name: item.name };
  });
}

export function saveService(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof serviceInput>, correlationId: string, id?: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.configureClinic, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organizationId}, 0))`);
    const [specialty] = await tx.select({ id: specialties.id }).from(specialties).where(and(
      eq(specialties.organizationId, organizationId), eq(specialties.id, input.specialtyId),
    ));
    if (!specialty) throw new AccessError('unavailable');
    const fields = { ...input, key: normalized(input.name) };
    const selection = {
      id: services.id, name: services.name, durationMinutes: services.durationMinutes, specialtyId: services.specialtyId, priceCents: services.priceCents,
    };
    if (id) {
      const scopedService = and(eq(services.organizationId, organizationId), eq(services.id, id));
      const [service] = await tx.update(services).set(fields)
        .where(and(scopedService, or(
          sql`${services.name} IS DISTINCT FROM ${input.name}`,
          sql`${services.specialtyId} IS DISTINCT FROM ${input.specialtyId}::uuid`,
          sql`${services.durationMinutes} IS DISTINCT FROM ${input.durationMinutes}::integer`,
          input.priceCents === undefined ? undefined : sql`${services.priceCents} IS DISTINCT FROM ${input.priceCents}::integer`,
        ))).returning(selection);
      if (!service) {
        const [current] = await tx.select(selection).from(services).where(scopedService);
        if (!current) throw new AccessError('unavailable');
        return current;
      }
      await record(tx, actorId, organizationId, service.id, correlationId, 'clinic.service.saved');
      return service;
    }

    const [service] = await tx.insert(services).values({ organizationId, ...fields }).onConflictDoNothing()
      .returning(selection);
    if (!service) {
      const [current] = await tx.select(selection).from(services).where(and(
        eq(services.organizationId, organizationId), eq(services.specialtyId, input.specialtyId), eq(services.key, fields.key),
      ));
      if (current?.name === input.name && current.durationMinutes === input.durationMinutes
        && (input.priceCents === undefined || current.priceCents === input.priceCents)) return current;
      throw new ClinicConflict('Já existe um serviço com este nome nesta especialidade.');
    }
    await record(tx, actorId, organizationId, service.id, correlationId, 'clinic.service.saved');
    return service;
  });
}
