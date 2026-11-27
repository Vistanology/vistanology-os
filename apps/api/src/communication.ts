import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  chatHistory, chatOverview, createChat, exportMonthlyReport, listMonthlyReports, noticeCategories,
  readClinicAudit, readNotices, rebuildMonthlyReport, seeChat, seeNotices, sendChat, setNoticePreference,
} from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { clinicScope, organizationRoute } from './guards.js';
import { monthlyExport } from './report-export.js';

const threadPath = organizationRoute.extend({ id: z.uuid() });
const category = z.enum(noticeCategories);
const format = z.enum(['pdf', 'xlsx', 'csv']);
const contentTypes = {
  pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8',
};

export function registerCommunication(app: FastifyInstance, db: Database, auth: Auth, origin: string) {
  const base = '/api/organizations/:organizationId';

  app.get(base + '/chat', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return chatOverview(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/chat', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.strictObject({ people: z.array(z.uuid()).min(1).max(19), title: z.string().trim().min(2).max(100).nullable() }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira os participantes e o nome da conversa.' });
    return createChat(db, scope.actorId, scope.organizationId, input.data.people, input.data.title);
  });
  app.get(base + '/chat/:id', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = threadPath.safeParse(req.params);
    const input = z.object({ query: z.string().trim().max(100).default(''), before: z.coerce.number().int().positive().max(2147483647).optional() }).safeParse(req.query);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira a busca de mensagens.' });
    return chatHistory(db, scope.actorId, scope.organizationId, params.data.id, input.data.query, input.data.before);
  });
  app.post(base + '/chat/:id', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = threadPath.safeParse(req.params);
    const input = z.strictObject({ message: z.string().trim().min(1).max(2000), key: z.uuid() }).safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira a mensagem.' });
    return sendChat(db, scope.actorId, scope.organizationId, params.data.id, input.data.message, input.data.key);
  });
  app.patch(base + '/chat/:id/read', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = threadPath.safeParse(req.params);
    const input = z.strictObject({ through: z.number().int().positive().max(2147483647) }).safeParse(req.body);
    if (!params.success || !input.success) return reply.code(400).send({ message: 'Confira a conversa.' });
    return seeChat(db, scope.actorId, scope.organizationId, params.data.id, input.data.through);
  });

  app.get(base + '/notices', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const query = z.object({ category: category.optional() }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ message: 'Selecione uma categoria válida.' });
    return readNotices(db, scope.actorId, scope.organizationId, query.data.category);
  });
  app.patch(base + '/notices/read', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.strictObject({ id: z.uuid().optional() }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira o aviso.' });
    return seeNotices(db, scope.actorId, scope.organizationId, input.data.id);
  });
  app.patch(base + '/notices/preferences', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.strictObject({ category, toast: z.boolean() }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira a preferência.' });
    return setNoticePreference(db, scope.actorId, scope.organizationId, input.data.category, input.data.toast);
  });

  app.get(base + '/reports', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return listMonthlyReports(db, scope.actorId, scope.organizationId);
  });
  app.post(base + '/reports', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const input = z.strictObject({ period: z.iso.date().refine((value) => value.endsWith('-01')), reason: z.string().trim().min(8).max(300) }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ message: 'Confira a competência e a justificativa.' });
    return rebuildMonthlyReport(db, scope.actorId, scope.organizationId, input.data.period, input.data.reason, req.id);
  });
  app.get(base + '/reports/:id/:format', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (!scope) return;
    const params = threadPath.extend({ format }).safeParse(req.params);
    if (!params.success) return reply.code(404).send({ message: 'Relatório indisponível.' });
    const file = params.data.format;
    const { report, name } = await exportMonthlyReport(db, scope.actorId, scope.organizationId, params.data.id, req.id);
    const data = await monthlyExport(file, name, report.period, report.revision, report.timeZone, report.metrics);
    return reply.type(contentTypes[file])
      .header('Content-Disposition', 'attachment; filename="vista-saude-' + report.period.slice(0, 7) + '-v' + report.revision + '.' + file + '"')
      .send(data);
  });
  app.get(base + '/audit', async (req, reply) => {
    const scope = await clinicScope(auth, origin, req, reply);
    if (scope) return readClinicAudit(db, scope.actorId, scope.organizationId);
  });
}
