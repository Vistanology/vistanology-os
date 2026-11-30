import { createHash } from 'node:crypto';
import { and, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database, Transaction } from './database.js';
import { auditEvents, clinicSettings, organizations, professionalProfiles, scheduleWindows } from './schema.js';

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const zone = z.string().min(1).max(64).refine((name) => {
  try { return Boolean(new Intl.DateTimeFormat('pt-BR', { timeZone: name })); }
  catch { return false; }
});

function validLogo(value: string) {
  const prefix = 'data:image/webp;base64,';
  if (!value.startsWith(prefix) || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(prefix.length))) return false;
  const bytes = Buffer.from(value.slice(prefix.length), 'base64');
  if (bytes.length < 30 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP'
    || bytes.readUInt32LE(4) + 8 !== bytes.length) return false;
  const chunk = bytes.toString('ascii', 12, 16);
  let width = 0;
  let height = 0;
  if (chunk === 'VP8X' && !(bytes[20]! & 2)) {
    width = bytes.readUIntLE(24, 3) + 1;
    height = bytes.readUIntLE(27, 3) + 1;
  } else if (chunk === 'VP8L' && bytes[20] === 0x2f) {
    const shape = bytes.readUInt32LE(21);
    width = (shape & 0x3fff) + 1;
    height = ((shape >>> 14) & 0x3fff) + 1;
  } else if (chunk === 'VP8 ' && bytes.readUIntLE(23, 3) === 0x2a019d) {
    width = bytes.readUInt16LE(26) & 0x3fff;
    height = bytes.readUInt16LE(28) & 0x3fff;
  }
  if (width < 1 || width > 160 || height < 1 || height > 160) return false;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    if (!['VP8X', 'VP8L', 'VP8 ', 'ALPH', 'ICCP'].includes(type) || (type === 'ICCP' && size > 2048)) return false;
    offset += 8 + size + (size % 2);
  }
  return offset === bytes.length;
}

export const clinicProfileInput = z.strictObject({
  expectedVersion: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().trim().min(2).max(120),
  timeZone: zone,
  email: z.email().max(254).nullable(),
  phone: z.string().trim().min(8).max(24).nullable(),
  address: z.string().trim().min(3).max(250).nullable(),
  accentColor: z.string().regex(/^#[a-f0-9]{6}$/i).nullable(),
  logoImage: z.string().max(18200).refine(validLogo).nullable().optional(),
  opensAt: clock,
  closesAt: clock,
  bufferMinutes: z.number().int().min(0).max(120),
  careMode: z.enum(['particular', 'insurance', 'both']),
  approval: z.enum(['manual', 'automatic']),
  scheduleChanges: z.enum(['review', 'immediate', 'blocked']),
}).refine((value) => value.opensAt < value.closesAt);

export const scheduleWindowInput = z.strictObject({
  professionalId: z.uuid().nullable(),
  day: z.iso.date().nullable(),
  weekday: z.number().int().min(1).max(7).nullable(),
  type: z.enum(['block', 'hours']),
  beginsAt: clock,
  endsAt: clock,
  reason: z.string().trim().min(2).max(120),
}).refine((value) => (value.day === null) !== (value.weekday === null) && value.beginsAt < value.endsAt
  && (value.type === 'block' || (value.day !== null && value.professionalId !== null)));

async function profileSnapshot(tx: Transaction, organization: string) {
  const [profile] = await tx.select({ name: organizations.name, timeZone: organizations.timeZone, category: organizations.category, settings: clinicSettings })
    .from(organizations).leftJoin(clinicSettings, eq(clinicSettings.organizationId, organizations.id)).where(eq(organizations.id, organization));
  if (!profile) throw new AccessError('unavailable');
  const version = createHash('sha256').update(JSON.stringify({ organization, ...profile })).digest('hex');
  return { ...profile, version };
}

export function clinicProfile(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.configureClinic, async (tx, _org, grants) => {
    if (!grants.has(organizationPermissions.rename)) throw new AccessError('missing-permission');
    return profileSnapshot(tx, organization);
  });
}

export function updateClinicProfile(db: Database, actor: string, organization: string,
  input: z.infer<typeof clinicProfileInput>, correlationId: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.configureClinic, async (tx, _org, grants) => {
    if (!grants.has(organizationPermissions.rename)) throw new AccessError('missing-permission');
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organization},0))`);
    await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organization)).for('update');
    await tx.select({ id: clinicSettings.organizationId }).from(clinicSettings).where(eq(clinicSettings.organizationId, organization)).for('update');
    const current = await profileSnapshot(tx, organization);
    if (current.version !== input.expectedVersion) throw new ClinicConflict('As configurações foram alteradas desde a abertura desta edição. Consulte a versão atual e revise seu rascunho.', 'stale_clinic_profile');
    const { rows: [result] } = await tx.execute<{ saved: boolean }>(sql`
      select vista_private.save_clinic_identity(${organization},${input.name},${input.timeZone},${input.opensAt},${input.closesAt}) as saved`);
    if (!result?.saved) throw new ClinicConflict('Revise os agendamentos futuros antes de mudar o fuso ou reduzir o funcionamento.');
    const settings = {
      contactEmail: input.email, contactPhone: input.phone, address: input.address, accentColor: input.accentColor,
      logoImage: input.logoImage,
      opensAt: input.opensAt, closesAt: input.closesAt, bufferMinutes: input.bufferMinutes, careMode: input.careMode,
      approval: input.approval, scheduleChanges: input.scheduleChanges,
    };
    await tx.insert(clinicSettings).values({ organizationId: organization, ...settings }).onConflictDoUpdate({
      target: clinicSettings.organizationId, set: settings,
    });
    await tx.insert(auditEvents).values({
      organizationId: organization, actorId: actor, action: 'clinic.settings.updated', resourceId: organization, correlationId,
    });
    return { saved: true, organization: { id: organization, name: input.name, timeZone: input.timeZone }, profile: await profileSnapshot(tx, organization) };
  });
}

export function scheduleWindowsForDay(db: Database, actor: string, organization: string, day: string) {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay() || 7;
  return withOrganization(db, actor, organization, organizationPermissions.agendaManage, (tx) =>
    tx.select().from(scheduleWindows).where(and(eq(scheduleWindows.organizationId, organization),
      or(eq(scheduleWindows.day, day), eq(scheduleWindows.weekday, weekday)))).orderBy(scheduleWindows.beginsAt));
}

export function addScheduleWindow(db: Database, actor: string, organization: string,
  input: z.infer<typeof scheduleWindowInput>, correlationId: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.configureClinic, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organization},0))`);
    if (input.professionalId) {
      const [person] = await tx.select({ id: professionalProfiles.membershipId }).from(professionalProfiles)
        .where(and(eq(professionalProfiles.organizationId, organization), eq(professionalProfiles.membershipId, input.professionalId),
          eq(professionalProfiles.active, true)));
      if (!person) throw new AccessError('unavailable');
    }
    const { rows: [result] } = await tx.execute<{ fits: boolean }>(sql`select vista_private.schedule_window_fits(${organization},
      ${input.professionalId},${input.day},${input.weekday},${input.beginsAt},${input.endsAt},${input.type}) as fits`);
    if (!result?.fits) throw new ClinicConflict('Reagende os atendimentos atingidos antes de alterar os horários.');
    const [saved] = await tx.insert(scheduleWindows).values({ organizationId: organization, ...input }).onConflictDoNothing().returning();
    if (!saved) throw new ClinicConflict('Já existe um horário excepcional para este profissional neste dia.');
    await tx.insert(auditEvents).values({
      organizationId: organization, actorId: actor, action: 'clinic.schedule.window.created', resourceId: saved.id, correlationId,
    });
    return saved;
  });
}

export function removeScheduleWindow(db: Database, actor: string, organization: string, rule: string, correlationId: string) {
  return withOrganization(db, actor, organization, organizationPermissions.configureClinic, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + organization},0))`);
    const where = and(eq(scheduleWindows.organizationId, organization), eq(scheduleWindows.id, rule));
    const [existing] = await tx.select({ id: scheduleWindows.id }).from(scheduleWindows).where(where);
    if (!existing) throw new AccessError('unavailable');
    const { rows: [result] } = await tx.execute<{ allowed: boolean }>(sql`select vista_private.schedule_window_removable(${organization},${rule}) as allowed`);
    if (!result?.allowed) throw new ClinicConflict('O horário excepcional ainda tem atendimentos agendados.');
    await tx.delete(scheduleWindows).where(where);
    await tx.insert(auditEvents).values({
      organizationId: organization, actorId: actor, action: 'clinic.schedule.window.removed', resourceId: rule, correlationId,
    });
    return { removed: true };
  });
}

export function logClinicContext(db: Database, actor: string, organization: string,
  operation: 'opened' | 'closed', correlationId: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => {
    await tx.insert(auditEvents).values({
      organizationId: organization, actorId: actor, action: 'clinic.context.' + operation, resourceId: organization, correlationId,
    });
    return { saved: true };
  });
}
