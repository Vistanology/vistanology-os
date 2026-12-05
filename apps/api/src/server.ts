import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import { z } from 'zod';
import { fromNodeHeaders } from 'better-auth/node';
import { AccessError, ClinicConflict, listOrganizations, readOrganization, renameOrganization } from '../../../packages/foundation/src/index.js';
import type { Auth, Database } from '../../../packages/foundation/src/index.js';
import { registerAccount } from './account.js';
import { registerAgenda } from './agenda.js';
import { registerClinic } from './clinic.js';
import { registerClinicSettings } from './clinic-settings.js';
import { registerCommunication } from './communication.js';
import { registerFinance } from './finance.js';
import { registerInsurance } from './insurance.js';
import { registerPatients } from './patients.js';
import { registerPatientImport } from './patient-import.js';
import { registerPublicBooking } from './public-booking.js';
import { registerPay } from './pay.js';
import { registerPlatform } from './platform.js';
import { registerPush } from './push.js';
import { registerTeam } from './team.js';
import { registerReceptionEngine } from './reception-engine.js';
import { registerReception } from './reception.js';
import { registerWhatsApp } from './whatsapp-cloud.js';
import { registerWapi,type WapiIngress } from './wapi.js';
import { registerWaitlist } from './waitlist.js';

const organizationParams = z.object({ organizationId: z.uuid() });
const renameBody = z.strictObject({ name: z.string().trim().min(2).max(120) });
const publicAuth = new Set([
  'POST /api/auth/sign-up/email', 'POST /api/auth/sign-in/email', 'POST /api/auth/sign-out',
  'GET /api/auth/verify-email', 'POST /api/auth/request-password-reset', 'POST /api/auth/reset-password',
]);

export function createServer({ db, auth, origin, publicSecret, pushPublicKey, whatsApp, wapi, alineDemo }: {
  db: Database; auth: Auth; origin: string; publicSecret: string; pushPublicKey?: string; alineDemo?: boolean;
  whatsApp?: { appSecret: string; verifyToken: string; dataSecret?: string; allowLive?: boolean; binding?: { waba:string; phone:string; recipient?:string } };
  wapi?: WapiIngress;
}) {
  const app = Fastify({
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: 32_768,
    logController: new LogController({ disableRequestLogging: true }),
  });
  app.addHook('onSend', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AccessError) {
      const missing = error.reason === 'missing-permission';
      return reply.code(missing ? 403 : 404).send({
        message: missing ? 'Você não tem permissão para esta ação.' : 'O estabelecimento está indisponível.',
      });
    }
    if (error instanceof ClinicConflict) return reply.code(409).send({ message: error.message, code: error.code });
    if (error instanceof Error && error.cause instanceof Error && 'code' in error.cause
      && (error.cause.code === '40P01' || error.cause.code === '40001')) {
      return reply.header('Retry-After', '1').code(409).send({
        code: 'concurrent_write', message: 'A agenda mudou durante a solicitação. Tente novamente com a mesma chave.',
      });
    }
    if (error instanceof Error && error.cause instanceof Error && 'code' in error.cause && error.cause.code === '23P01') {
      return reply.code(409).send({ message: 'Este horário está indisponível. Escolha outro horário.' });
    }
    if (error instanceof Error && error.cause instanceof Error && 'constraint' in error.cause
      && error.cause.constraint === 'reception_booking_in_progress') {
      return reply.code(409).send({ message: 'A reserva já possui registro de recepção.' });
    }
    if (error instanceof Error && error.cause instanceof Error && 'constraint' in error.cause) {
      if (error.cause.constraint === 'appointment_requires_deposit') {
        return reply.code(409).send({ code: 'deposit_required', message: 'Este procedimento exige uma pré-reserva com sinal.' });
      }
      if (error.cause.constraint === 'appointment_requires_review') {
        return reply.code(409).send({ code: 'review_required', message: 'Agende este procedimento com a equipe da clínica.' });
      }
      if (error.cause.constraint === 'appointment_hold_unavailable' || error.cause.constraint === 'appointment_hold_state') {
        return reply.code(409).send({ code: 'hold_unavailable', message: 'A pré-reserva não está disponível nesta condição.' });
      }
      if (error.cause.constraint === 'appointment_idempotency_conflict') {
        return reply.code(409).send({ code: 'idempotency_conflict', message: 'A chave já foi usada com outros dados.' });
      }
      if (error.cause.constraint === 'appointment_invalid_session') {
        return reply.code(401).send({ code: 'invalid_scheduling_session', message: 'Inicie outra sessão de agendamento.' });
      }
      if (['pay_refund_conflict', 'pay_manual_conflict'].includes(String(error.cause.constraint))) {
        return reply.code(409).send({ code: 'refund_conflict', message: 'O estorno conflita com o saldo ou com um pedido existente.' });
      }
      if (error.cause.constraint === 'appointment_hold_limit') {
        return reply.header('Retry-After', '60').code(429).send({ code: 'hold_limit', message: 'Há muitas pré-reservas ativas. Aguarde ou cancele uma reserva.' });
      }
      if (error.cause.constraint === 'scheduling_policy_invalid') {
        return reply.code(422).send({ code: 'invalid_scheduling_policy', message: 'Confira se o sinal é compatível com o preço e a política do procedimento.' });
      }
      if (error.cause.constraint === 'reception_chat_conflict') return reply.code(409).send({ message: 'O atendimento mudou. Confira o estado atual.' });
      if (error.cause.constraint === 'commercial_feature_disabled') return reply.code(409).send({ message: 'Este recurso está desabilitado no contrato.' });
      if (error.cause.constraint === 'commercial_seat_limit') return reply.code(409).send({ message: 'O limite de vagas do contrato foi atingido.' });
    }
    if (error instanceof Error && error.cause instanceof Error && 'code' in error.cause && error.cause.code === '23505') {
      return reply.code(409).send({ message: 'Já existe um registro com estes dados.' });
    }
    const status = error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
      ? error.statusCode : 500;
    if (status < 500) return reply.code(status).send({ message: 'A solicitação não pôde ser processada.' });
    request.log.error({ requestId: request.id }, 'Falha não tratada na API');
    return reply.code(500).send({ message: 'Ocorreu um erro ao processar a solicitação.' });
  });

  app.get('/api/health', async (_request, reply) => {
    try {
      await db.$client.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    handler: async (request, reply) => {
      const headers = fromNodeHeaders(request.headers);
      headers.delete('content-length');
      headers.set('x-vista-peer-ip', request.ip);
      const url = new URL(request.url, origin);
      if (url.origin !== origin) return reply.code(400).send();
      const route = request.method + ' ' + url.pathname;
      if (!publicAuth.has(route) && !(request.method === 'GET' && /^\/api\/auth\/reset-password\/[^/]+$/.test(url.pathname))) {
        return reply.code(404).send({ message: 'A operação não está disponível.' });
      }
      const response = await auth.handler(new Request(url, {
        method: request.method, headers,
        body: request.method === 'POST' && request.body ? JSON.stringify(request.body) : undefined,
      }));
      for (const [key, value] of response.headers) {
        if (key !== 'set-cookie') reply.header(key, value);
      }
      const cookies = response.headers.getSetCookie();
      if (cookies.length) reply.header('Set-Cookie', cookies);
      if (response.ok && (route.endsWith('/sign-in/email') || route.endsWith('/sign-up/email'))) {
        const result = z.object({
          user: z.object({ id: z.uuid(), name: z.string(), email: z.string() }),
        }).parse(await response.json());
        return reply.code(response.status).send(result);
      }
      return reply.code(response.status).send(response.body ? await response.text() : null);
    },
  });

  app.get('/api/organizations', async (request, reply) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session?.user.emailVerified) return reply.code(401).send({ message: 'Entre para continuar.' });
    return listOrganizations(db, session.user.id);
  });

  app.get('/api/organizations/:organizationId', async (request, reply) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session?.user.emailVerified) return reply.code(401).send({ message: 'Entre para continuar.' });
    const params = organizationParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ message: 'O estabelecimento está indisponível.' });
    return readOrganization(db, session.user.id, params.data.organizationId);
  });

  app.patch('/api/organizations/:organizationId', async (request, reply) => {
    if (request.headers.origin !== origin) return reply.code(403).send({ message: 'Origem inválida.' });
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session?.user.emailVerified) return reply.code(401).send({ message: 'Entre para continuar.' });
    const params = organizationParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ message: 'O estabelecimento está indisponível.' });
    const body = renameBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: 'Informe um nome com 2 a 120 caracteres.' });
    return renameOrganization(db, session.user.id, params.data.organizationId, body.data.name, request.id);
  });

  registerAccount(app, db, auth, origin);
  registerAgenda(app, db, auth, origin);
  registerClinic(app, db, auth, origin);
  registerClinicSettings(app, db, auth, origin);
  registerTeam(app, db, auth, origin);
  registerInsurance(app, db, auth, origin);
  registerPatients(app, db, auth, origin);
  registerPatientImport(app, db, auth, origin);
  registerPublicBooking(app, db, auth, origin, publicSecret);
  if (whatsApp) registerWhatsApp(app, db, whatsApp, whatsApp.dataSecret ?? publicSecret, whatsApp.allowLive, whatsApp.binding);
  if (wapi) registerWapi(app,db,wapi);
  registerPay(app, db, auth, origin, publicSecret, alineDemo);
  registerReceptionEngine(app, db, auth, origin, publicSecret, alineDemo);
  registerWaitlist(app, db, auth, origin, publicSecret);
  registerReception(app, db, auth, origin);
  registerFinance(app, db, auth, origin);
  registerCommunication(app, db, auth, origin);
  registerPlatform(app, db, auth, origin);
  registerPush(app, db, auth, origin, pushPublicKey);
  return app;
}
