import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { organizationPermissions, AccessError, setActor, withOrganization } from './access.js';
import { auditEvents, monthlyReports, noticePreferences, staffNotices } from './schema.js';
import type { Database } from './database.js';
import { ClinicConflict } from './clinic.js';

export const noticeCategories = ['reception', 'agenda', 'schedule', 'chat', 'finance', 'reports', 'commercial'] as const;
type NoticeCategory = typeof noticeCategories[number];

export function personalAgenda(db: Database, actor: string) {
  return db.transaction(async (tx) => {
    await setActor(tx, actor);
    const { rows } = await tx.execute<{
      id: string; organizationId: string; name: string; timeZone: string; service: string; startsAt: Date; endsAt: Date;
    }>(sql`select id, organization_id as "organizationId", name, time_zone as "timeZone",
      service, starts_at as "startsAt", ends_at as "endsAt" from vista_private.personal_agenda()`);
    return rows;
  });
}

export function chatOverview(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.chatUse, async (tx) => {
    const people = await tx.execute<{ id: string; name: string }>(sql`select * from vista_private.chat_people(${organization})`);
    const threads = await tx.execute<{ id: string; title: string | null; people: string[]; unread: number }>(sql`
      select c.id, c.title, (select array_agg(p.user_id order by p.user_id)
        from staff_conversation_participant p where (p.organization_id, p.conversation_id) = (c.organization_id, c.id)) as people,
        (select count(*)::int from staff_conversation_message m
          where (m.organization_id, m.conversation_id) = (c.organization_id, c.id) and m.sender_id <> ${actor}
            and m.sequence > own.seen_through) as unread
      from staff_conversation c join staff_conversation_participant own
        on (own.organization_id, own.conversation_id) = (c.organization_id, c.id) and own.user_id = ${actor}
      where c.organization_id = ${organization} order by c.created_at desc limit 200
    `);
    return { people: people.rows, threads: threads.rows };
  });
}

export function createChat(db: Database, actor: string, organization: string, people: string[], title: string | null) {
  return withOrganization(db, actor, organization, organizationPermissions.chatUse, async (tx) => {
    const { rows } = await tx.execute<{ id: string | null }>(sql`select vista_private.create_conversation(
      ${organization}, ARRAY[${sql.join(people.map((id) => sql`${id}::uuid`), sql`, `)}]::uuid[], ${title}) as id`);
    const id = rows[0]?.id;
    if (!id) throw new ClinicConflict('Confira os participantes e o tipo da conversa.');
    return { id };
  });
}

export function chatHistory(db: Database, actor: string, organization: string, thread: string, search: string, before?: number) {
  return withOrganization(db, actor, organization, organizationPermissions.chatUse, async (tx) => {
    const { rows: [scope] } = await tx.execute<{ visible: boolean }>(sql`select vista_private.chat_member(${organization}, ${thread}) as visible`);
    if (!scope?.visible) throw new AccessError('unavailable');
    const { rows } = await tx.execute<{ id: string; sequence: number; senderId: string; message: string; createdAt: Date }>(sql`
      select id, sequence, sender_id as "senderId", message, created_at as "createdAt"
      from staff_conversation_message
      where organization_id = ${organization} and conversation_id = ${thread}
        and (${before ?? null}::int is null or sequence < ${before ?? null})
        and strpos(lower(message), lower(${search})) > 0
      order by sequence desc limit 51
    `);
    return { entries: rows.slice(0, 50).reverse(), before: rows.length > 50 ? rows[49]?.sequence : null };
  });
}

export function sendChat(db: Database, actor: string, organization: string, thread: string, message: string, key: string) {
  return withOrganization(db, actor, organization, organizationPermissions.chatUse, async (tx) => {
    const { rows: [saved] } = await tx.execute<{ id: string | null }>(sql`
      select vista_private.post_chat_message(${organization}, ${thread}, ${message}, ${key}) as id`);
    if (!saved?.id) throw new AccessError('unavailable');
    return { id: saved.id };
  });
}

export function seeChat(db: Database, actor: string, organization: string, thread: string, through: number) {
  return withOrganization(db, actor, organization, organizationPermissions.chatUse, async (tx) => {
    const { rows: [entry] } = await tx.execute<{ saved: boolean }>(sql`
      select vista_private.mark_chat_read(${organization}, ${thread}, ${through}) as saved`);
    if (!entry?.saved) throw new AccessError('unavailable');
    return { saved: true };
  });
}

export function readNotices(db: Database, actor: string, organization: string, category?: NoticeCategory) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => {
    const where = and(eq(staffNotices.organizationId, organization), eq(staffNotices.userId, actor),
      category ? eq(staffNotices.category, category) : undefined);
    const entries = await tx.select().from(staffNotices).where(where).orderBy(desc(staffNotices.createdAt), desc(staffNotices.id)).limit(100);
    const preferences = await tx.select({ category: noticePreferences.category, toast: noticePreferences.toast })
      .from(noticePreferences).where(and(eq(noticePreferences.organizationId, organization), eq(noticePreferences.userId, actor)));
    const [counts] = await tx.select({ unread: sql<number>`count(*)::int` }).from(staffNotices)
      .where(and(where, isNull(staffNotices.readAt)));
    return { entries, preferences, unread: counts?.unread ?? 0 };
  });
}

export function noticeUpdates(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => tx.select({
    id: staffNotices.id, category: staffNotices.category, event: staffNotices.event,
  }).from(staffNotices).leftJoin(noticePreferences, and(eq(noticePreferences.organizationId, staffNotices.organizationId),
    eq(noticePreferences.userId, staffNotices.userId), eq(noticePreferences.category, staffNotices.category)))
    .where(and(eq(staffNotices.organizationId, organization), eq(staffNotices.userId, actor), isNull(staffNotices.readAt),
      sql`coalesce(${noticePreferences.toast}, true)`))
    .orderBy(desc(staffNotices.createdAt), desc(staffNotices.id)).limit(30));
}

export function seeNotices(db: Database, actor: string, organization: string, id?: string) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => {
    await tx.update(staffNotices).set({ readAt: new Date() }).where(and(
      eq(staffNotices.organizationId, organization), eq(staffNotices.userId, actor), isNull(staffNotices.readAt),
      id ? eq(staffNotices.id, id) : undefined,
    ));
    return { saved: true };
  });
}

export function setNoticePreference(db: Database, actor: string, organization: string, category: NoticeCategory, toast: boolean) {
  return withOrganization(db, actor, organization, organizationPermissions.view, async (tx) => {
    await tx.insert(noticePreferences).values({ organizationId: organization, userId: actor, category, toast })
      .onConflictDoUpdate({ target: [noticePreferences.organizationId, noticePreferences.userId, noticePreferences.category], set: { toast } });
    return { saved: true };
  });
}

export function listMonthlyReports(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.reportRead, async (tx, _org, grants) => ({
    canRebuild: grants.has(organizationPermissions.reportRebuild),
    entries: await tx.select().from(monthlyReports).where(eq(monthlyReports.organizationId, organization))
      .orderBy(desc(monthlyReports.period), desc(monthlyReports.revision)).limit(120),
  }));
}

export function exportMonthlyReport(db: Database, actor: string, organization: string, id: string, correlationId: string) {
  return withOrganization(db, actor, organization, organizationPermissions.reportRead, async (tx, org) => {
    const [report] = await tx.select().from(monthlyReports).where(and(eq(monthlyReports.organizationId, organization), eq(monthlyReports.id, id)));
    if (!report) throw new AccessError('unavailable');
    await tx.insert(auditEvents).values({ organizationId: organization, actorId: actor, action: 'report.exported', resourceId: id, correlationId });
    return { report, name: org.name };
  });
}

export function rebuildMonthlyReport(db: Database, actor: string, organization: string, period: string, reason: string, correlation: string) {
  return withOrganization(db, actor, organization, organizationPermissions.reportRebuild, async (tx) => {
    const { rows: [saved] } = await tx.execute<{ id: string | null }>(sql`
      select vista_private.rebuild_monthly_report(${organization}, ${period}, ${reason}, ${correlation}) as id`);
    if (!saved?.id) throw new ClinicConflict('Escolha um mês encerrado do estabelecimento.');
    return { id: saved.id };
  });
}

export async function processMonthlyReport(db: Database) {
  const { rows: [result] } = await db.execute<{ id: string | null }>(sql`select vista_private.generate_due_monthly_report() as id`);
  return result?.id ?? null;
}

export function cleanupCommunication(db: Database) {
  return db.execute(sql`select vista_private.cleanup_communication()`);
}

export function readClinicAudit(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.auditRead, (tx) => tx.select().from(auditEvents)
    .where(eq(auditEvents.organizationId, organization)).orderBy(desc(auditEvents.createdAt), desc(auditEvents.id)).limit(200));
}
