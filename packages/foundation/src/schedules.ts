import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Transaction, Database } from './database.js';
import type { z } from 'zod';
import type { scheduleChangeInput } from './clinic-contracts.js';
import { auditEvents, clinicSettings, memberships, outbox, professionalHours, professionalProfiles, scheduleChanges, user } from './schema.js';

export const scheduleEvents = ['clinic.schedule.requested', 'clinic.schedule.decided'] as const;
type ChangeContext = { organizationId: string; membershipId: string; weekday: number };
type Hours = { opensAt: string; closesAt: string };
type Change = z.infer<typeof scheduleChangeInput>;

function shiftWhere(scope: ChangeContext) {
  return and(eq(professionalHours.organizationId, scope.organizationId), eq(professionalHours.membershipId, scope.membershipId),
    eq(professionalHours.weekday, scope.weekday));
}

export async function lockShift(tx: Transaction, { organizationId, membershipId, weekday }: ChangeContext) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'schedule:' + organizationId + ':' + membershipId + ':' + weekday}, 0))`);
}

async function checkNewHours(tx: Transaction, scope: ChangeContext, hours: Hours) {
  const { rows } = await tx.execute(sql`select vista_private.can_shift_hours(
    ${scope.organizationId}, ${scope.membershipId}, ${scope.weekday}, ${hours.opensAt}, ${hours.closesAt}
  ) as allowed`);
  if (rows[0]?.allowed !== true) throw new ClinicConflict('O horário proposto conflita com agendamentos futuros.');
}

async function currentShift(tx: Transaction, scope: ChangeContext) {
  const [shift] = await tx.select().from(professionalHours).where(shiftWhere(scope));
  return shift;
}

function updateShift(tx: Transaction, scope: ChangeContext, requested: Hours) {
  return tx.insert(professionalHours).values({ ...scope, ...requested }).onConflictDoUpdate({
    target: [professionalHours.organizationId, professionalHours.membershipId, professionalHours.weekday],
    set: { ...requested, revision: sql`${professionalHours.revision} + 1` },
  });
}

async function recordChange(
  tx: Transaction, actorId: string, organizationId: string, resourceId: string, correlationId: string, type: typeof scheduleEvents[number],
) {
  await tx.insert(auditEvents).values({ organizationId, actorId, action: type, resourceId, correlationId });
  await tx.insert(outbox).values({ organizationId, type, resourceId, correlationId });
}

async function ownProfessional(tx: Transaction, actorId: string, organizationId: string) {
  const [member] = await tx.select({ id: memberships.id }).from(memberships)
    .innerJoin(professionalProfiles, and(eq(professionalProfiles.organizationId, memberships.organizationId),
      eq(professionalProfiles.membershipId, memberships.id), eq(professionalProfiles.active, true)))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, actorId)));
  return member;
}

export function readScheduleChanges(db: Database, actorId: string, organizationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.view, async (tx, _organization, grants) => {
    const professional = grants.has(organizationPermissions.scheduleRequest) && await ownProfessional(tx, actorId, organizationId);
    const review = grants.has(organizationPermissions.scheduleReview);
    if (!professional && !review) throw new AccessError('missing-permission');
    const [settings] = await tx.select({ policy: clinicSettings.scheduleChanges }).from(clinicSettings)
      .where(eq(clinicSettings.organizationId, organizationId));
    const history = await tx.select({ ...getTableColumns(scheduleChanges), requestedByName: user.name })
      .from(scheduleChanges).innerJoin(user, eq(user.id, scheduleChanges.requestedBy)).where(eq(scheduleChanges.organizationId, organizationId))
      .orderBy(sql`${scheduleChanges.createdAt} DESC`).limit(100);
    return { canRequest: !!professional && settings?.policy !== 'blocked', canReview: review, changes: history };
  });
}

export function requestScheduleChange(
  db: Database, actorId: string, organizationId: string, input: Change, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.scheduleRequest, async (tx) => {
    const professional = await ownProfessional(tx, actorId, organizationId);
    if (!professional) throw new AccessError('missing-permission');
    const scope = { organizationId, membershipId: professional.id, weekday: input.weekday };
    await lockShift(tx, scope);
    const [settings] = await tx.select({ policy: clinicSettings.scheduleChanges }).from(clinicSettings)
      .where(eq(clinicSettings.organizationId, organizationId));
    if (settings?.policy === 'blocked') throw new AccessError('missing-permission');

    const [pending] = await tx.select().from(scheduleChanges).where(and(
      eq(scheduleChanges.organizationId, organizationId), eq(scheduleChanges.membershipId, professional.id),
      eq(scheduleChanges.weekday, input.weekday), eq(scheduleChanges.status, 'pending'),
    ));
    if (pending) {
      if (pending.proposedOpensAt.slice(0, 5) === input.opensAt && pending.proposedClosesAt.slice(0, 5) === input.closesAt
        && pending.reason === input.reason) return pending;
      throw new ClinicConflict('Já existe uma solicitação pendente para este dia.');
    }
    const previous = await currentShift(tx, scope);
    if (previous?.opensAt.slice(0, 5) === input.opensAt && previous.closesAt.slice(0, 5) === input.closesAt) {
      throw new ClinicConflict('Seu horário já corresponde à alteração solicitada.');
    }

    const immediate = settings?.policy === 'immediate';
    const [change] = await tx.insert(scheduleChanges).values({
      ...scope, requestedBy: actorId, reason: input.reason,
      previousOpensAt: previous?.opensAt, previousClosesAt: previous?.closesAt, previousRevision: previous?.revision ?? 0,
      proposedOpensAt: input.opensAt, proposedClosesAt: input.closesAt,
      status: immediate ? 'approved' : 'pending', decidedBy: immediate ? actorId : null, decidedAt: immediate ? new Date() : null,
    }).returning();
    if (!change) throw new Error('A solicitação não foi registrada.');
    if (immediate) {
      await checkNewHours(tx, scope, input);
      await updateShift(tx, scope, { opensAt: input.opensAt, closesAt: input.closesAt });
    }
    await recordChange(tx, actorId, organizationId, change.id, correlationId, immediate ? 'clinic.schedule.decided' : 'clinic.schedule.requested');
    return change;
  });
}

export function decideScheduleChange(
  db: Database, actorId: string, organizationId: string, changeId: string,
  decision: 'approved' | 'rejected', correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.scheduleReview, async (tx) => {
    const where = and(eq(scheduleChanges.organizationId, organizationId), eq(scheduleChanges.id, changeId));
    const [initial] = await tx.select().from(scheduleChanges).where(where);
    if (!initial) throw new AccessError('unavailable');
    const scope = { organizationId, membershipId: initial.membershipId, weekday: initial.weekday };
    await lockShift(tx, scope);
    const [change] = await tx.select().from(scheduleChanges).where(where);
    if (!change) throw new AccessError('unavailable');
    if (change.status === decision) return change;
    if (change.status !== 'pending') throw new ClinicConflict('A solicitação já foi decidida.');

    if (decision === 'approved') {
      const { rows } = await tx.execute(sql`select vista_private.professional_is_active(${organizationId}, ${change.membershipId}) as active`);
      if (rows[0]?.active !== true) throw new ClinicConflict('O vínculo do profissional está indisponível.');
      const previous = await currentShift(tx, scope);
      if ((previous?.revision ?? 0) !== change.previousRevision) {
        throw new ClinicConflict('O horário mudou desde a solicitação. Revise a proposta antes de decidir.');
      }
      const requested = { opensAt: change.proposedOpensAt, closesAt: change.proposedClosesAt };
      await checkNewHours(tx, scope, requested);
      await updateShift(tx, scope, requested);
    }

    const [result] = await tx.update(scheduleChanges).set({ status: decision, decidedBy: actorId, decidedAt: new Date() })
      .where(and(where, eq(scheduleChanges.status, 'pending'))).returning();
    if (!result) throw new ClinicConflict('A decisão não pôde ser aplicada.');
    await recordChange(tx, actorId, organizationId, change.id, correlationId, 'clinic.schedule.decided');
    return result;
  });
}
