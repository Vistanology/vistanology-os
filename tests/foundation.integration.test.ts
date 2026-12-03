import { randomInt, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import { appConfig, changePushStatus, claimEvent, claimPush, connect, createAuth, databaseConfig, distributeWaitlist, expirePublicReservations, finishPush, isPushProvider, localDirectory, organizationPermissions, processEvent, processMonthlyReport, readPushStatus, setActor, setOrganization, vistaSaude } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import * as schema from '../packages/foundation/src/schema.js';
import { demo, demoCredentials, fixtureIdentity, seedDemo } from '../packages/foundation/src/seed.js';
import { createClinicFixture, nextWeekday } from './clinic-fixture.js';
import { createPublicFixture } from './public-fixture.js';

const settings = appConfig(true);
const admin = connect(databaseConfig('migration', true));
const appDb = connect(settings.DATABASE_URL);
const worker = connect(databaseConfig('worker', true));
const messages: { type: string; url: string }[] = [];
let password: string;

const auth = createAuth(appDb.db, {
  origin: settings.APP_ORIGIN, secret: settings.BETTER_AUTH_SECRET,
  mail: async (message) => { messages.push(message); },
});
const server = createServer({ db: appDb.db, auth, origin: settings.APP_ORIGIN, publicSecret: settings.BETTER_AUTH_SECRET });
const origin = settings.APP_ORIGIN;
let cali: string;
let missFortune: string;
let professional: string;
let receptionist: string;

function required(value: string | undefined) {
  if (!value) throw new Error('Fixture ausente.');
  return value;
}

async function signIn(email: string, credential: string) {
  return server.inject({
    method: 'POST', url: '/api/auth/sign-in/email', headers: { origin },
    remoteAddress: '198.18.' + randomInt(0, 256) + '.' + randomInt(1, 255),
    payload: { email, password: credential },
  });
}

async function credentials(email: string) {
  const response = await signIn(email, required(password));
  expect(response.statusCode, response.payload).toBe(200);
  return { origin, cookie: response.cookies.map((cookie) => cookie.name + '=' + cookie.value).join('; ') };
}

beforeAll(async () => {
  await runMigrations(admin.db);
  ({ password } = await demoCredentials(localDirectory(), true));
  const fixtures = await seedDemo(admin.db, auth, password);
  cali = required(fixtures.ids[demo.cali.slug]);
  missFortune = required(fixtures.ids[demo.missFortune.slug]);
  professional = fixtures.professional;
  receptionist = fixtures.receptionist;
  // Browser runs leave legitimate pending events in the shared test database.
  const { rows } = await admin.db.execute(sql`select count(*)::integer as count from outbox_event where completed_at is null and failed_at is null`);
  const total = Number(rows[0]?.count ?? 0);
  for (let index = 0; index <= total; index++) {
    if (await processEvent(worker.db) === 'idle') break;
  }
});

afterAll(async () => {
  await server.close();
  await Promise.all([admin.close(), appDb.close(), worker.close()]);
});

describe('identidade e fronteiras do Vista Saúde', () => {
  it('registra, verifica, autentica e revoga uma sessão de verdade', async () => {
    const email = 'nova-' + randomUUID() + '@vista-demo.test';
    const credential = 'Sintetica-' + randomUUID();
    const signup = await server.inject({
      method: 'POST', url: '/api/auth/sign-up/email', headers: { origin },
      payload: { email, password: credential, name: 'Conta de integração' },
    });
    expect(signup.statusCode, signup.payload).toBe(200);
    const pending = await signIn(email, credential);
    expect(pending.statusCode).toBe(403);
    const verification = messages.at(-1);
    expect(verification?.type).toBe('verify-email');
    const url = new URL(required(verification?.url));
    const verified = await server.inject({ url: url.pathname + url.search });
    expect(verified.statusCode, verified.payload).toBeLessThan(400);

    const signedIn = await signIn(email, credential);
    expect(signedIn.statusCode, signedIn.payload).toBe(200);
    const headers = { origin, cookie: signedIn.cookies.map((c) => c.name + '=' + c.value).join('; ') };
    const empty = await server.inject({ url: '/api/organizations', headers });
    expect(empty.json()).toEqual([]);

    const signedOut = await server.inject({ method: 'POST', url: '/api/auth/sign-out', headers });
    expect(signedOut.statusCode).toBe(200);
    const revoked = await server.inject({ url: '/api/organizations', headers });
    expect(revoked.statusCode).toBe(401);
  });

  it('redefine a senha por link local e invalida as sessões antigas', async () => {
    const email = 'recuperacao-' + randomUUID() + '@vista-demo.test';
    const oldPassword = 'Sintetica-' + randomUUID();
    const remoteAddress = '198.19.' + randomInt(0, 256) + '.' + randomInt(1, 255);
    const signup = await server.inject({
      method: 'POST', url: '/api/auth/sign-up/email', headers: { origin }, remoteAddress,
      payload: { email, password: oldPassword, name: 'Conta de recuperação' },
    });
    expect(signup.statusCode).toBe(200);
    const verification = new URL(required(messages.at(-1)?.url));
    const verified = await server.inject({ url: verification.pathname + verification.search, remoteAddress });
    expect(verified.statusCode).toBeLessThan(400);
    const session = await signIn(email, oldPassword);
    expect(session.statusCode).toBe(200);
    const headers = { origin, cookie: session.cookies.map((c) => c.name + '=' + c.value).join('; ') };

    const recovery = await server.inject({
      method: 'POST', url: '/api/auth/request-password-reset', headers: { origin }, remoteAddress,
      payload: { email, redirectTo: '/redefinir-senha' },
    });
    expect(recovery.statusCode).toBe(200);
    const message = messages.at(-1);
    expect(message?.type).toBe('reset-password');
    const reset = new URL(required(message?.url));
    const redirection = await server.inject({ url: reset.pathname + reset.search, remoteAddress });
    expect(redirection.statusCode).toBe(302);
    const callback = new URL(required(redirection.headers.location), origin);
    expect(callback.pathname).toBe('/redefinir-senha');
    const token = required(callback.searchParams.get('token') ?? undefined);
    const newPassword = 'Nova-sintetica-' + randomUUID();
    const result = await server.inject({
      method: 'POST', url: '/api/auth/reset-password', headers: { origin }, remoteAddress,
      payload: { token, newPassword },
    });
    expect(result.statusCode).toBe(200);
    expect((await server.inject({ url: '/api/organizations', headers })).statusCode).toBe(401);
    expect((await signIn(email, oldPassword)).statusCode).toBe(401);
    expect((await signIn(email, newPassword)).statusCode).toBe(200);
  });

  it('troca de clínica com a mesma conta sem herdar o cargo de proprietário', async () => {
    const headers = await credentials(demo.professional.email);
    const list = await server.inject({ url: '/api/organizations', headers });
    expect(list.statusCode).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: cali, products: [vistaSaude] }),
      expect.objectContaining({ id: missFortune, products: [vistaSaude] }),
    ]));
    expect((await server.inject({ url: '/api/organizations/' + missFortune, headers })).statusCode).toBe(200);
    const response = await server.inject({
      method: 'PATCH', url: '/api/organizations/' + missFortune, headers, payload: { name: 'Nome sintético' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('nega leitura fora do vínculo e preserva a fronteira do administrador global', async () => {
    const headers = await credentials(demo.receptionist.email);
    expect((await server.inject({ url: '/api/organizations/' + cali, headers })).statusCode).toBe(200);
    expect((await server.inject({ url: '/api/organizations/' + missFortune, headers })).statusCode).toBe(404);
    const operator = await credentials(demo.operator.email);
    expect((await server.inject({ url: '/api/organizations', headers: operator })).json()).toEqual([]);
    expect((await server.inject({ url: '/api/organizations/' + cali, headers: operator })).statusCode).toBe(404);
    expect((await server.inject({
      method: 'PATCH', url: '/api/organizations/' + cali,
      headers: { ...headers, origin: 'http://127.0.0.1:4999' }, payload: { name: 'Sintético' },
    })).statusCode).toBe(403);
  });

  it('reavalia o direito ao produto e o vínculo durante a sessão', async () => {
    const headers = await credentials(demo.professional.email);
    try {
      await admin.db.update(schema.entitlements).set({ status: 'suspended' }).where(eq(schema.entitlements.organizationId, cali));
      expect((await server.inject({ url: '/api/organizations/' + cali, headers })).statusCode).toBe(404);
      await admin.db.update(schema.memberships).set({ status: 'inactive' }).where(and(
        eq(schema.memberships.organizationId, missFortune), eq(schema.memberships.userId, professional),
      ));
      expect((await server.inject({ url: '/api/organizations/' + missFortune, headers })).statusCode).toBe(404);
      const visible = (await server.inject({ url: '/api/organizations', headers })).json<{ id: string }[]>();
      expect(visible.some((entry) => entry.id === missFortune)).toBe(false);
    } finally {
      await admin.db.update(schema.entitlements).set({ status: 'active' }).where(eq(schema.entitlements.organizationId, cali));
      await admin.db.update(schema.memberships).set({ status: 'active' }).where(and(
        eq(schema.memberships.organizationId, missFortune), eq(schema.memberships.userId, professional),
      ));
    }
  });

  it('encerra o SSE aberto quando a sessão ou o direito ao produto é revogado', async () => {
    const sseServer = createServer({ db: appDb.db, auth, origin, publicSecret: settings.BETTER_AUTH_SECRET });
    const address = await sseServer.listen({ host: '127.0.0.1', port: 0 });
    const url = '/api/organizations/' + cali + '/reception/stream';
    async function closesAfter(headers: Awaited<ReturnType<typeof credentials>>, revoke: () => Promise<void>) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(address + url, { headers, signal: controller.signal });
        expect(response.status).toBe(200);
        const stream = response.body?.getReader();
        if (!stream) throw new Error('Conexão SSE ausente.');
        expect(new TextDecoder().decode((await stream.read()).value)).toContain('connected');
        await revoke();
        expect((await stream.read()).done).toBe(true);
      } finally { clearTimeout(timeout); controller.abort(); }
    }
    try {
      await closesAfter(await credentials(demo.professional.email), async () => {
        await admin.db.update(schema.entitlements).set({ status: 'suspended' }).where(eq(schema.entitlements.organizationId, cali));
      });
      await admin.db.update(schema.entitlements).set({ status: 'active' }).where(eq(schema.entitlements.organizationId, cali));
      const session = await credentials(demo.professional.email);
      await closesAfter(session, async () => {
        const response = await sseServer.inject({ method: 'POST', url: '/api/auth/sign-out', headers: session });
        expect(response.statusCode).toBe(200);
      });
      expect((await sseServer.inject({ url, headers: session })).statusCode).toBe(401);
    } finally {
      await admin.db.update(schema.entitlements).set({ status: 'active' }).where(eq(schema.entitlements.organizationId, cali));
      await sseServer.close();
    }
  }, 20_000);

  it('aplica RLS com conexão reutilizada e nega tentativas com contexto cruzado', async () => {
    const connection = await appDb.pool.connect();
    try {
      const role = await connection.query<{ rolbypassrls: boolean; rolsuper: boolean }>(
        'SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user',
      );
      expect(role.rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
      const protection = await connection.query(
        'SELECT relrowsecurity, relforcerowsecurity, pg_get_userbyid(relowner) AS owner FROM pg_class WHERE oid = \'organization\'::regclass',
      );
      expect(protection.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true, owner: 'vista_migrate' });
      expect((await connection.query('SELECT id FROM organization')).rows).toEqual([]);
      await connection.query('BEGIN');
      await connection.query("SELECT set_config('vista.actor_id', $1, true), set_config('vista.organization_id', $2, true)", [receptionist, cali]);
      expect((await connection.query('SELECT id FROM organization')).rows).toEqual([{ id: cali }]);
      await connection.query('COMMIT');
      expect((await connection.query('SELECT id FROM organization')).rows).toEqual([]);
      await connection.query('BEGIN');
      await connection.query("SELECT set_config('vista.actor_id', $1, true), set_config('vista.organization_id', $2, true)", [receptionist, missFortune]);
      expect((await connection.query('SELECT id FROM organization')).rows).toEqual([]);
      expect((await connection.query('SELECT id FROM organization_role')).rows).toEqual([]);
      await connection.query('ROLLBACK');
    } finally {
      await connection.query('ROLLBACK');
      connection.release();
    }

    await appDb.db.transaction(async (tx) => {
      await setActor(tx, professional);
      await setOrganization(tx, missFortune);
      expect(await tx.update(schema.organizations).set({ name: 'Operação indevida' })
        .where(eq(schema.organizations.id, missFortune)).returning()).toEqual([]);
    });
  });

  it('rejeita a associação entre vínculo e cargo de outra clínica na chave estrangeira', async () => {
    const [membership] = await admin.db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, cali)).limit(1);
    const [role] = await admin.db.select().from(schema.roles).where(eq(schema.roles.organizationId, missFortune)).limit(1);
    expect(membership).toBeDefined();
    expect(role).toBeDefined();
    await expect(admin.db.insert(schema.membershipRoles).values({
      organizationId: cali, membershipId: required(membership?.id), roleId: required(role?.id),
    })).rejects.toMatchObject({ cause: { code: '23503' } });
  });
});

describe('auditoria e fila persistente', () => {
  it('persiste alteração, auditoria e outbox e processa com a credencial do worker', async () => {
    const newName = 'Cali Saúde · ' + randomUUID();
    const headers = await credentials(demo.professional.email);
    const previous = await admin.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.organizationId, cali));

    for (let attempt = 0; attempt < 2; attempt++) {
      const renamed = await server.inject({
        method: 'PATCH', url: '/api/organizations/' + cali, headers, payload: { name: newName },
      });
      expect(renamed.statusCode, renamed.payload).toBe(200);
      expect(renamed.json()).toMatchObject({ name: newName });
    }

    const events = await admin.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.organizationId, cali));
    expect(events).toHaveLength(previous.length + 1);
    const audit = events.find((event) => !previous.some((known) => known.id === event.id));
    expect(audit).toMatchObject({ actorId: professional, action: 'organization.renamed' });
    const [pending] = await admin.db.select().from(schema.outbox).where(eq(schema.outbox.correlationId, required(audit?.correlationId)));
    expect(pending).toMatchObject({ organizationId: cali, completedAt: null });
    const leasedId = required(pending?.id);

    await worker.db.transaction(async (tx) => {
      await setOrganization(tx, missFortune);
      await tx.execute(sql`select set_config('vista.event_id', ${leasedId}, true)`);
      expect(await tx.select().from(schema.outbox)).toEqual([]);
    });
    await expect(appDb.db.execute(sql`select * from vista_private.claim_outbox()`)).rejects.toMatchObject({
      cause: { code: '42501' },
    });

    const freshWorker = connect(databaseConfig('worker', true));
    try {
      for (let attempt = 0; attempt < 30; attempt++) {
        if (await processEvent(freshWorker.db) === 'idle') break;
      }
      const receipts = await admin.db.select().from(schema.processedEvents).where(eq(schema.processedEvents.eventId, leasedId));
      expect(receipts).toHaveLength(1);
      expect(receipts[0]?.organizationId).toBe(cali);
    } finally {
      await freshWorker.close();
      await admin.db.update(schema.organizations).set({ name: demo.cali.name }).where(eq(schema.organizations.id, cali));
    }
  });

  it('reclama a mesma vaga de processamento uma vez entre conexões concorrentes', async () => {
    const [pending] = await admin.db.insert(schema.outbox).values({
      organizationId: missFortune, type: 'organization.renamed', resourceId: missFortune, correlationId: randomUUID(),
    }).returning({ id: schema.outbox.id });
    const id = required(pending?.id);
    const results = await Promise.all([claimEvent(worker.db), claimEvent(worker.db)]);
    expect(results.filter((job) => job?.id === id)).toHaveLength(1);
    // Expire the fixture lease to exercise recovery without waiting for a minute.
    await admin.db.update(schema.outbox).set({ leaseUntil: new Date(0) }).where(eq(schema.outbox.id, id));
    expect(await processEvent(worker.db)).toBe('delivered');
    const [processed] = await admin.db.select().from(schema.outbox).where(eq(schema.outbox.id, id));
    expect(processed?.attempts).toBe(2);
    expect(processed?.completedAt).toBeInstanceOf(Date);
  });
});

describe('central pessoal e convites', () => {
  it('agrega somente avisos e atividade do ator com acesso vigente ao produto', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const owner = await credentials(demo.professional.email);
    const other = await credentials(demo.receptionist.email);
    const notice = randomUUID();
    const audit = randomUUID();
    await admin.db.insert(schema.staffNotices).values({
      id: notice, organizationId: clinic.id, userId: professional, category: 'agenda', event: 'appointment.booked',
      resourceId: randomUUID(), sourceId: randomUUID(),
    });
    await admin.db.insert(schema.auditEvents).values({
      id: audit, organizationId: clinic.id, actorId: professional, action: 'organization.renamed',
      resourceId: clinic.id, correlationId: randomUUID(),
    });
    const url = '/api/account/hub';
    expect((await server.inject({ url })).statusCode).toBe(401);
    const read = await server.inject({ url, headers: owner });
    expect(read.statusCode, read.payload).toBe(200);
    expect(read.json()).toMatchObject({ unread: expect.any(Number),
      notices: expect.arrayContaining([expect.objectContaining({ id: notice, organizationId: clinic.id })]),
      activity: expect.arrayContaining([expect.objectContaining({ id: audit, organizationId: clinic.id })]) });
    expect(read.json().notices.find((item: { id: string }) => item.id === notice)).not.toHaveProperty('patientName');
    const noticesUrl = '/api/account/notices?organizationId=' + clinic.id + '&category=agenda';
    const history = await server.inject({ url: noticesUrl, headers: owner });
    expect(history.statusCode, history.payload).toBe(200);
    expect(history.json()).toMatchObject({ matched: 1, unread: 1, page: 1, hasNext: false, items: [{ id: notice }] });
    expect((await server.inject({ url: noticesUrl, headers: other })).json()).toMatchObject({ matched: 0, items: [] });
    const foreign = (await server.inject({ url, headers: other })).json<{ notices: { id: string }[]; activity: { id: string }[] }>();
    expect(foreign.notices.some(item => item.id === notice)).toBe(false);
    expect(foreign.activity.some(item => item.id === audit)).toBe(false);
    await admin.db.update(schema.memberships).set({ status: 'inactive' }).where(eq(schema.memberships.id, clinic.membershipId));
    const revoked = (await server.inject({ url, headers: owner })).json<{ notices: { id: string }[]; activity: { id: string }[] }>();
    expect(revoked.notices.some(item => item.id === notice)).toBe(false);
    expect(revoked.activity.some(item => item.id === audit)).toBe(false);
    expect((await server.inject({ url: noticesUrl, headers: owner })).json()).toMatchObject({ matched: 0, items: [] });
  });

  it('altera perfil e preferência, lista sessões sem tokens e encerra somente a sessão escolhida', async () => {
    const headers = await credentials(demo.professional.email);
    const second = await credentials(demo.professional.email);
    const other = await credentials(demo.receptionist.email);
    const ownSession = await server.inject({ url: '/api/account/sessions', headers: second });
    const id = ownSession.json<{ id: string; current: boolean }[]>().find((value) => value.current)?.id;
    expect(id).toBeDefined();
    expect(ownSession.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id, current: true }),
    ]));
    expect(ownSession.payload).not.toContain('"token"');
    expect((await server.inject({ url: '/api/auth/list-sessions', headers })).statusCode).toBe(404);

    const revoke = '/api/account/sessions/' + required(id);
    expect((await server.inject({ method: 'DELETE', url: revoke, headers: other })).statusCode).toBe(404);
    expect((await server.inject({ method: 'DELETE', url: revoke, headers: second })).statusCode).toBe(409);
    expect((await server.inject({ method: 'DELETE', url: revoke, headers })).statusCode).toBe(200);
    expect((await server.inject({ url: '/api/account', headers: second })).statusCode).toBe(401);

    try {
      expect((await server.inject({
        method: 'PATCH', url: '/api/account/profile', headers, payload: { name: 'Nome sintético atualizado' },
      })).statusCode).toBe(200);
      expect((await server.inject({
        method: 'PATCH', url: '/api/account/preferences', headers, payload: { timeZone: 'America/Manaus' },
      })).statusCode).toBe(200);
      expect((await server.inject({ url: '/api/account', headers })).json()).toMatchObject({
        user: { name: 'Nome sintético atualizado' }, preferences: { timeZone: 'America/Manaus' },
      });
      expect((await server.inject({ url: '/api/account', headers: other })).json()).not.toMatchObject({
        preferences: { timeZone: 'America/Manaus' },
      });
    } finally {
      await server.inject({ method: 'PATCH', url: '/api/account/profile', headers, payload: { name: demo.professional.name } });
      await server.inject({ method: 'PATCH', url: '/api/account/preferences', headers, payload: { timeZone: 'America/Sao_Paulo' } });
    }
  });

  it('restringe convites, confere o e-mail verificado e aceita uma vez sob concorrência', async () => {
    const email = 'convidado-' + randomUUID() + '@vista-demo.test';
    const credential = 'Sintetica-' + randomUUID();
    const recipient = await auth.api.signUpEmail({ body: { name: 'Convidado', email, password: credential } });
    const verification = new URL(required(messages.at(-1)?.url));
    const owner = await credentials(demo.professional.email);
    const other = await credentials(demo.receptionist.email);
    const payload = { email, role: 'professional' };
    const url = '/api/organizations/' + cali + '/invitations';
    expect((await server.inject({ method: 'POST', url, headers: other, payload })).statusCode).toBe(403);
    expect((await server.inject({
      method: 'POST', url: '/api/organizations/' + missFortune + '/invitations', headers: owner, payload,
    })).statusCode).toBe(403);
    expect((await server.inject({
      method: 'POST', url, headers: owner, payload: { email, role: 'owner' },
    })).statusCode).toBe(400);
    const issued = await server.inject({ method: 'POST', url, headers: owner, payload });
    expect(issued.statusCode, issued.payload).toBe(200);
    const invitation = issued.json<{ id: string }>();
    const retry = await server.inject({ method: 'POST', url, headers: owner, payload });
    expect(retry.json()).toMatchObject({ id: invitation.id });

    const acceptExpired = '/api/account/invitations/' + invitation.id + '/accept';
    expect((await server.inject({ method: 'POST', url: acceptExpired, headers: other })).statusCode).toBe(404);
    expect((await signIn(email, credential)).statusCode).toBe(403);
    expect((await server.inject({
      url: verification.pathname + verification.search, remoteAddress: '198.19.' + randomInt(0, 256) + '.' + randomInt(1, 255),
    })).statusCode).toBeLessThan(400);
    const signInRecipient = await signIn(email, credential);
    expect(signInRecipient.statusCode, signInRecipient.payload).toBe(200);
    const headers = { origin, cookie: signInRecipient.cookies.map((c) => c.name + '=' + c.value).join('; ') };
    await admin.db.update(schema.invitations).set({ createdAt: new Date(0), expiresAt: new Date(1) })
      .where(eq(schema.invitations.id, invitation.id));
    expect((await server.inject({ method: 'POST', url: acceptExpired, headers })).statusCode).toBe(404);
    const reissued = await server.inject({ method: 'POST', url, headers: owner, payload });
    expect(reissued.statusCode, reissued.payload).toBe(200);
    const valid = reissued.json<{ id: string }>();
    expect(valid.id).not.toBe(invitation.id);
    const accept = '/api/account/invitations/' + valid.id + '/accept';
    expect((await server.inject({ url: '/api/account/invitations', headers })).json()).toEqual([
      expect.objectContaining({ id: valid.id, organization: demo.cali.name }),
    ]);
    const responses = await Promise.all([
      server.inject({ method: 'POST', url: accept, headers }),
      server.inject({ method: 'POST', url: accept, headers }),
    ]);
    for (const response of responses) {
      expect(response.statusCode, response.payload).toBe(200);
      expect(response.json()).toEqual({ organizationId: cali });
    }
    expect((await server.inject({ url: '/api/account/invitations', headers })).json()).toEqual([]);
    const historyUrl = '/api/account/invitations/history';
    const history = await server.inject({ url: historyUrl, headers });
    expect(history.statusCode, history.payload).toBe(200);
    expect(history.json()).toEqual([
      expect.objectContaining({ id: valid.id, status: 'accepted' }),
      expect.objectContaining({ id: invitation.id, status: 'expired' }),
    ]);
    expect((await server.inject({ url: historyUrl, headers: other })).json()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: valid.id })]));
    expect((await server.inject({ url: '/api/organizations/' + cali, headers })).json()).toMatchObject({ canInvite: false });
    expect((await server.inject({ url: '/api/organizations/' + missFortune, headers })).statusCode).toBe(404);
    const audits = await admin.db.select().from(schema.auditEvents).where(and(
      eq(schema.auditEvents.resourceId, valid.id), eq(schema.auditEvents.action, 'organization.invite-accepted'),
    ));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.actorId).toBe(recipient.user.id);
  });
});

describe('Vista Saúde Core', () => {
  it('persiste seis etapas, retoma do próximo passo e só cria o perfil profissional do proprietário real', async () => {
    const fixture = await createClinicFixture(admin.db, professional);
    const headers = await credentials(demo.professional.email);
    const other = await credentials(demo.receptionist.email);
    const base = '/api/organizations/' + fixture.id + '/clinic';
    const stage = (payload: object) => server.inject({ method: 'PATCH', url: base + '/onboarding', headers, payload });
    expect((await server.inject({ url: base, headers: other })).statusCode).toBe(404);
    expect((await server.inject({ url: base, headers })).json()).toMatchObject({ configured: false, setup: { step: 1 } });
    expect((await stage({ step: 3, ownerPractices: true })).statusCode).toBe(409);

    const contact = { step: 1, email: 'clinica@vista-demo.test', phone: '', address: 'Endereço sintético' };
    const responses = await Promise.all([stage(contact), stage(contact)]);
    for (const response of responses) {
      expect(response.statusCode, response.payload).toBe(200);
      expect(response.json()).toEqual({ step: 2 });
    }
    expect((await server.inject({ url: base, headers })).json()).toMatchObject({
      configured: false, setup: { step: 2, address: contact.address },
    });
    const audit = await admin.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.organizationId, fixture.id));
    expect(audit).toHaveLength(1);

    for (const entry of [
      { step: 2, specialties: ['Fisioterapia', 'fisioterapia', 'Medicina'] },
      { step: 3, ownerPractices: true },
      { step: 4, team: { reception: 2, professional: 3, manager: 1, assistant: 0 } },
      { step: 5, careMode: 'both' },
      { step: 6, approval: 'manual', opensAt: '08:00', closesAt: '17:00' },
    ]) {
      const response = await stage(entry);
      expect(response.statusCode, response.payload).toBe(200);
      expect(response.json()).toEqual({ step: entry.step + 1 });
    }
    const current = await server.inject({ url: base, headers });
    expect(current.statusCode, current.payload).toBe(200);
    expect(current.json()).toMatchObject({
      configured: true, setup: { step: 7, ownerPractices: true },
      specialties: [{ name: 'Fisioterapia' }, { name: 'Medicina' }],
      professionals: [{ name: demo.professional.name }],
    });
    const memberships = await admin.db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, fixture.id));
    expect(memberships).toHaveLength(1);
  });

  it('cadastra e edita serviços autorizados e rejeita especialidade pertencente a outra clínica', async () => {
    const first = await createClinicFixture(admin.db, professional);
    const second = await createClinicFixture(admin.db, professional);
    const headers = await credentials(demo.professional.email);
    const base = '/api/organizations/' + first.id + '/clinic';
    const special = await server.inject({
      method: 'POST', url: base + '/specialties', headers, payload: { name: 'Medicina' },
    });
    expect(special.statusCode, special.payload).toBe(200);
    const specialtyId = special.json<{ id: string }>().id;
    const otherClinicService = await server.inject({
      method: 'POST', url: '/api/organizations/' + second.id + '/clinic/services', headers,
      payload: { name: 'Primeira consulta', specialtyId, durationMinutes: 35 },
    });
    expect(otherClinicService.statusCode).toBe(404);
    const save = await server.inject({
      method: 'POST', url: base + '/services', headers, payload: { name: 'Primeira consulta', specialtyId, durationMinutes: 35 },
    });
    expect(save.statusCode, save.payload).toBe(200);
    const serviceId = save.json<{ id: string }>().id;
    const changed = await server.inject({
      method: 'PATCH', url: base + '/services/' + serviceId, headers,
      payload: { name: 'Primeira consulta', specialtyId, durationMinutes: 40 },
    });
    expect(changed.statusCode, changed.payload).toBe(200);
    expect(changed.json()).toMatchObject({ id: serviceId, durationMinutes: 40 });
    const receptionistHeaders = await credentials(demo.receptionist.email);
    const rejected = await server.inject({
      method: 'POST', url: '/api/organizations/' + cali + '/clinic/specialties',
      headers: receptionistHeaders, payload: { name: 'Especialidade de teste' },
    });
    expect(rejected.statusCode).toBe(403);
  });

  it('registra a proposta, aplica somente a aprovação autorizada e mantém o horário quando a próxima proposta é recusada', async () => {
    const fixture = await createClinicFixture(admin.db, professional);
    const organizationId = fixture.id;
    const [member] = await admin.db.insert(schema.memberships).values({ organizationId, userId: receptionist }).returning();
    const [role] = await admin.db.insert(schema.roles).values({ organizationId, code: 'professional', name: 'Profissional' }).returning();
    const membershipId = required(member?.id);
    const roleId = required(role?.id);
    await admin.db.insert(schema.rolePermissions).values([
      { organizationId, roleId, permission: organizationPermissions.view },
      { organizationId, roleId, permission: organizationPermissions.scheduleRequest },
    ]);
    await admin.db.insert(schema.membershipRoles).values({ organizationId, membershipId, roleId });
    const owner = await credentials(demo.professional.email);
    const requester = await credentials(demo.receptionist.email);
    const base = '/api/organizations/' + organizationId + '/clinic/schedule-changes';
    const payload = { weekday: 2, opensAt: '08:30', closesAt: '16:30', reason: 'Alteração administrativa de teste' };
    const requested = await server.inject({ method: 'POST', url: base, headers: requester, payload });
    expect(requested.statusCode, requested.payload).toBe(200);
    expect(requested.json()).toMatchObject({ status: 'pending', previousOpensAt: null });
    const id = requested.json<{ id: string }>().id;
    const readShift = () => admin.db.select().from(schema.professionalHours).where(eq(schema.professionalHours.organizationId, organizationId));
    expect(await readShift()).toEqual([]);
    const decision = { method: 'PATCH' as const, url: base + '/' + id, payload: { decision: 'approved' } };
    expect((await server.inject({ ...decision, headers: requester })).statusCode).toBe(403);
    const attempts = await Promise.all([
      server.inject({ ...decision, headers: owner }),
      server.inject({ ...decision, headers: owner }),
    ]);
    for (const result of attempts) {
      expect(result.statusCode, result.payload).toBe(200);
      expect(result.json()).toMatchObject({ status: 'approved', decidedBy: professional });
    }
    expect(await readShift()).toEqual([expect.objectContaining({ opensAt: '08:30:00', closesAt: '16:30:00', revision: 1 })]);

    const second = await server.inject({ method: 'POST', url: base, headers: requester, payload: { ...payload, opensAt: '09:00' } });
    expect(second.statusCode, second.payload).toBe(200);
    expect(second.json()).toMatchObject({ previousOpensAt: '08:30:00', previousRevision: 1 });
    const rejected = await server.inject({
      method: 'PATCH', url: base + '/' + second.json<{ id: string }>().id, headers: owner, payload: { decision: 'rejected' },
    });
    expect(rejected.statusCode, rejected.payload).toBe(200);
    expect(await readShift()).toEqual([expect.objectContaining({ opensAt: '08:30:00', revision: 1 })]);
    const events = await admin.db.select().from(schema.auditEvents).where(and(
      eq(schema.auditEvents.resourceId, id), eq(schema.auditEvents.action, 'clinic.schedule.decided'),
    ));
    expect(events).toHaveLength(1);
  });
});

describe('pacientes administrativos', () => {
  it('persiste e edita cadastro, mantém telefones compartilhados e isola busca e detalhes', async () => {
    const headers = await credentials(demo.professional.email);
    const operator = await credentials(demo.operator.email);
    const receptionistHeaders = await credentials(demo.receptionist.email);
    const base = '/api/organizations/' + cali + '/patients';
    const externalCode = randomUUID();
    const creationKey = randomUUID();
    const payload = {
      name: 'Pessoa Sintética ' + creationKey.slice(-6), phone: '(00) 90000-0000',
      email: 'paciente@vista-demo.test', externalCode, creationKey,
    };
    const created = await server.inject({ method: 'POST', url: base, headers: receptionistHeaders, payload });
    expect(created.statusCode, created.payload).toBe(200);
    expect(created.json()).toMatchObject({ phone: '+5500900000000', externalCode });
    const patientId = created.json<{ id: string }>().id;
    const repeated = await server.inject({ method: 'POST', url: base, headers: receptionistHeaders, payload });
    expect(repeated.json()).toMatchObject({ id: patientId });
    const duplicate = await server.inject({
      method: 'POST', url: base, headers: receptionistHeaders, payload: { ...payload, creationKey: randomUUID() },
    });
    expect(duplicate.statusCode).toBe(409);
    const shared = await server.inject({
      method: 'POST', url: base, headers: receptionistHeaders,
      payload: { ...payload, externalCode: null, creationKey: randomUUID() },
    });
    expect(shared.statusCode, shared.payload).toBe(200);
    expect(shared.json<{ id: string }>().id).not.toBe(patientId);
    expect((await server.inject({ url: base + '/' + patientId, headers: operator })).statusCode).toBe(404);
    expect((await server.inject({
      url: '/api/organizations/' + missFortune + '/patients/' + patientId, headers,
    })).statusCode).toBe(403);
    const changed = await server.inject({
      method: 'PATCH', url: base + '/' + patientId, headers,
      payload: { name: payload.name + ' Atualizada', phone: '', email: '', externalCode, expectedVersion: created.json<{ version: string }>().version },
    });
    expect(changed.statusCode, changed.payload).toBe(200);
    expect(changed.json()).toMatchObject({ id: patientId, email: null, phone: null });
    const found = await server.inject({
      method: 'POST', url: base + '/search', headers: receptionistHeaders, payload: { search: externalCode },
    });
    expect(found.json()).toMatchObject({ items: [{ id: patientId }], hasNext: false });
  });

  it('protege a ficha entre duas recepções, rejeita versões alheias e restringe seções por permissão', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const [role] = await admin.db.select().from(schema.roles).where(eq(schema.roles.organizationId, clinic.id));
    if (!role) throw new Error('Fixture sem papel.');
    await admin.db.delete(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, role.id));
    await admin.db.insert(schema.rolePermissions).values([
      organizationPermissions.view, organizationPermissions.patientRead, organizationPermissions.patientWrite,
    ].map(permission => ({ organizationId: clinic.id, roleId: role.id, permission })));
    const [second] = await admin.db.insert(schema.memberships).values({ organizationId: clinic.id, userId: receptionist }).returning();
    if (!second) throw new Error('Fixture sem recepção.');
    await admin.db.insert(schema.membershipRoles).values({ organizationId: clinic.id, membershipId: second.id, roleId: role.id });
    const users = await Promise.all([credentials(demo.professional.email), credentials(demo.receptionist.email)]);
    const base = '/api/organizations/' + clinic.id + '/patients';
    const fields = { name: 'Paciente Homônimo Sintético', phone: '+5511900000000', email: 'original@demo.test', externalCode: null };
    const created = await server.inject({ method: 'POST', url: base, headers: users[0], payload: { ...fields, creationKey: randomUUID() } });
    expect(created.statusCode, created.payload).toBe(200);
    const patient = created.json<{ id: string; version: string }>();
    await admin.db.update(schema.patients).set({ whatsappAllowed: true, whatsappPreferenceAt: new Date() }).where(eq(schema.patients.id, patient.id));
    const url = base + '/' + patient.id;
    const first = await server.inject({ url, headers: users[0] });
    const secondRead = await server.inject({ url, headers: users[1] });
    expect(first.json().version).toBe(secondRead.json().version);
    const writes = await Promise.all(users.map((headers, index) => server.inject({ method: 'PATCH', url, headers,
      payload: { ...fields, phone: '+551190000000' + (index + 1), expectedVersion: patient.version } })));
    expect(writes.map(r => r.statusCode).sort()).toEqual([200, 409]);
    const conflict = writes.find(r => r.statusCode === 409);
    expect(conflict?.json()).toMatchObject({ code: 'stale_patient' });
    const current = await server.inject({ url, headers: users[1] });
    const fresh = current.json<{ version: string; phone: string }>();
    expect(fresh.version).not.toBe(patient.version);
    const merged = await server.inject({ method: 'PATCH', url, headers: users[1], payload: {
      ...fields, phone: fresh.phone, email: 'revisado@demo.test', expectedVersion: fresh.version,
    } });
    expect(merged.statusCode, merged.payload).toBe(200);
    expect(merged.json()).toMatchObject({ phone: fresh.phone, email: 'revisado@demo.test' });
    const noop = await server.inject({ method: 'PATCH', url, headers: users[0], payload: {
      ...fields, phone: fresh.phone, email: 'revisado@demo.test', expectedVersion: merged.json().version,
    } });
    expect(noop.json().version).toBe(merged.json().version);
    expect((await server.inject({ method: 'PATCH', url, headers: users[1], payload: fields })).statusCode).toBe(400);
    const homonym = await server.inject({ method: 'POST', url: base, headers: users[0], payload: { ...fields, creationKey: randomUUID() } });
    expect((await server.inject({ method: 'PATCH', url, headers: users[0], payload: {
      ...fields, expectedVersion: homonym.json().version,
    } })).statusCode).toBe(409);
    const profile = await server.inject({ method: 'POST', url: url + '/administrative/search', headers: users[0], payload: {} });
    expect(profile.statusCode, profile.payload).toBe(200);
    expect(profile.json()).toMatchObject({ patient: { id: patient.id }, canAgenda: false, canFinance: false, finance: null });
    for (const section of ['appointments', 'history', 'returns', 'insurance', 'finance']) {
      expect((await server.inject({ method: 'POST', url: url + '/administrative/search', headers: users[1], payload: { section } })).statusCode).toBe(403);
    }
    const outside = await server.inject({ method: 'POST', url: '/api/organizations/' + cali + '/patients/' + patient.id + '/administrative/search', headers: users[1], payload: {} });
    expect(outside.statusCode).toBe(404);
    const page201 = await server.inject({ method: 'POST', url: base + '/search', headers: users[1], payload: { page: 201 } });
    expect(page201.statusCode).toBe(200); expect(page201.json().items).toEqual([]);
    const [stored] = await admin.db.select().from(schema.patients).where(eq(schema.patients.id, patient.id));
    expect(stored).toMatchObject({ whatsappAllowed: false, whatsappPreferenceAt: null });
    const edits = await admin.db.select().from(schema.auditEvents).where(and(eq(schema.auditEvents.organizationId, clinic.id), eq(schema.auditEvents.resourceId, patient.id), eq(schema.auditEvents.action, 'patient.updated')));
    expect(edits).toHaveLength(2);
  });

  it('pagina a ficha real e separa financeiro, retornos e convênios de pacientes homônimos', async () => {
    const email = randomUUID() + '@ficha-demo.test';
    const recordActor = await fixtureIdentity(admin.db, auth, { name: 'Profissional Ficha Demo', email }, password);
    const f = await createPublicFixture(admin.db, recordActor, receptionist);
    const organizationId = f.clinic.id, headers = await credentials(email);
    const people = await admin.db.insert(schema.patients).values([0, 1].map(() => ({ organizationId, name: 'Homônimo Ficha Demo', creationKey: randomUUID() }))).returning();
    const patient = people[0]!, other = people[1]!;
    const appointments = await admin.db.insert(schema.appointments).values(Array.from({ length: 56 }, (_, index) => {
      const startsAt = new Date(Date.UTC(2030, 0, index + 1, 12));
      return { organizationId, patientId: index === 55 ? other.id : patient.id, professionalId: f.primary,
        professionalUserId: recordActor, serviceId: f.service.id, serviceLabel: index === 55 ? 'Homônimo reservado' : 'Consulta Ficha Demo',
        startsAt, endsAt: new Date(startsAt.getTime() + 1800000), status: 'confirmed' as const, creationKey: randomUUID(),
        insurancePlanId: f.plan.id, insuranceAmountCents: 12345, insuranceExpectedDays: 30 };
    })).returning();
    await admin.db.insert(schema.appointmentHistory).values(appointments.map(a => ({ organizationId, appointmentId: a.id, actorId: recordActor, action: 'booked' as const })));
    await admin.db.insert(schema.obligations).values(appointments.map(a => ({ organizationId, appointmentId: a.id, payer: 'insurance' as const,
      expectedCents: a.patientId === patient.id ? 12345 : 999999, amountCents: a.patientId === patient.id ? 12345 : 999999, claimStage: 'unbilled' as const })));
    const first = appointments[0]!;
    await admin.db.insert(schema.receptionCheckIns).values({ organizationId, appointmentId: first.id, actorId: recordActor });
    await admin.db.insert(schema.administrativeEncounters).values({ organizationId, appointmentId: first.id, professionalUserId: recordActor, startedBy: recordActor, completedAt: new Date(Date.now() + 1000), completedBy: recordActor });
    await admin.db.insert(schema.returnRequests).values({ organizationId, encounterId: first.id, targetDate: '2030-03-01', suggestedMinutes: 30, billing: 'review', examReview: true });
    const url = '/api/organizations/' + organizationId + '/patients/' + patient.id + '/administrative/search';
    const call = (section: string, page = 1, period = 'all') => server.inject({ method: 'POST', url, headers, payload: { section, page, period } });
    for (const section of ['appointments', 'history']) {
      const page1 = await call(section); expect(page1.statusCode, page1.payload).toBe(200);
      expect(page1.json().items).toHaveLength(50); expect(page1.json().hasNext).toBe(true);
      const page2 = await call(section, 2); expect(page2.json().items).toHaveLength(5); expect(page2.json().hasNext).toBe(false);
      const ids = [...page1.json().items, ...page2.json().items].map((item: { id: string }) => item.id);
      expect(new Set(ids).size).toBe(55); expect(page1.payload + page2.payload).not.toContain('Homônimo reservado');
    }
    expect((await call('appointments', 1, 'past')).json().items).toHaveLength(0);
    expect((await call('returns')).json().items).toEqual([expect.objectContaining({ label: 'Consulta Ficha Demo', at: '2030-03-01', status: 'A agendar', detail: 'review' })]);
    expect((await call('insurance')).json().items).toEqual([expect.objectContaining({ label: 'Operadora Horizonte Demo · Plano Aurora Demo', status: '55 agendamento(s)' })]);
    const finance = await call('finance'); expect(finance.statusCode, finance.payload).toBe(200);
    expect(finance.json().finance).toMatchObject({ pageInfo: { matched: 55, hasNext: true }, summary: { billedCents: 55 * 12345, balanceCents: 55 * 12345 } });
    expect(finance.json().finance.items).toHaveLength(50);
    const finance2 = await call('finance', 2); expect(finance2.json().finance.items).toHaveLength(5);
    expect(finance2.json().finance.summary).toEqual(finance.json().finance.summary);
    expect((await server.inject({ method: 'POST', url: '/api/organizations/' + cali + '/patients/' + patient.id + '/administrative/search', headers, payload: { section: 'finance' } })).statusCode).toBe(404);
  });

  it('revisa CSV e XLSX, rejeita fórmulas e confirma o lote uma única vez no tenant', async () => {
    const fixture = await createClinicFixture(admin.db, professional);
    const headers = await credentials(demo.professional.email);
    const other = await credentials(demo.receptionist.email);
    const base = '/api/organizations/' + fixture.id + '/patients/imports';
    const mapping = { name: 0, phone: 1, email: 2, externalCode: 3 };
    const bytes = Buffer.from([
      'nome,telefone,email,identificador', 'Paciente Importado,,importacao@vista-demo.test,IMP-001',
      'Contato compartilhado,,importacao@vista-demo.test,IMP-002', 'Código repetido,,,IMP-001', 'Inválido,,email-invalido,IMP-003',
    ].join('\n'));
    const uploaded = await server.inject({
      method: 'POST', url: base + '?format=csv', headers: { ...headers, 'content-type': 'application/octet-stream' }, payload: bytes,
    });
    expect(uploaded.statusCode, uploaded.payload).toBe(200);
    expect(uploaded.json()).toMatchObject({ count: 4 });
    const job = uploaded.json<{ id: string }>().id;
    expect((await server.inject({ method: 'POST', url: base + '/' + job + '/preview', headers: other, payload: mapping })).statusCode).toBe(404);
    const preview = await server.inject({ method: 'POST', url: base + '/' + job + '/preview', headers, payload: mapping });
    expect(preview.statusCode, preview.payload).toBe(200);
    expect(preview.json<{ state: string }[]>().map((row) => row.state)).toEqual(['valid', 'contact', 'duplicate', 'invalid']);
    const request = {
      method: 'POST' as const, url: base + '/' + job + '/confirm', headers, payload: { mapping, includeContactWarnings: false },
    };
    const responses = await Promise.all([server.inject(request), server.inject(request)]);
    for (const response of responses) {
      expect(response.statusCode, response.payload).toBe(200);
      expect(response.json()).toEqual({ imported: 1, invalid: 1, duplicates: 1, warnings: 1 });
    }
    const [importJob] = await admin.db.select().from(schema.patientImports).where(eq(schema.patientImports.id, job));
    expect(importJob?.matrix).toBeNull();
    const saved = await admin.db.select().from(schema.patients).where(eq(schema.patients.organizationId, fixture.id));
    expect(saved).toEqual([expect.objectContaining({ name: 'Paciente Importado' })]);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Pacientes');
    sheet.addRow(['Nome', 'Telefone', 'E-mail', 'Identificador']);
    sheet.addRow(['Paciente de planilha', '', '', 'XLSX-001']);
    sheet.addRow([{ formula: '1+1', result: 2 }, '', '', 'XLSX-002']);
    const workbookBytes = Buffer.from(await workbook.xlsx.writeBuffer());
    const xlsx = await server.inject({
      method: 'POST', url: base + '?format=xlsx',
      headers: { ...headers, 'content-type': 'application/octet-stream' }, payload: workbookBytes,
    });
    expect(xlsx.statusCode, xlsx.payload).toBe(200);
    const xlsxPreview = await server.inject({
      method: 'POST', url: base + '/' + xlsx.json<{ id: string }>().id + '/preview', headers, payload: mapping,
    });
    expect(xlsxPreview.statusCode, xlsxPreview.payload).toBe(200);
    expect(xlsxPreview.json<{ state: string }[]>().map((row) => row.state)).toEqual(['valid', 'invalid']);
  });
});

describe('agenda em PostgreSQL', () => {
  it('protege a ocupação do profissional entre clínicas e preserva o histórico de alterações', async () => {
    const actor = { name: 'Agenda Integração', email: 'agenda-' + randomUUID() + '@vista-demo.test' };
    const actorId = await fixtureIdentity(admin.db, auth, actor, password);
    const a = await createClinicFixture(admin.db, actorId);
    const b = await createClinicFixture(admin.db, actorId);
    const day = nextWeekday(1);
    const headers = await credentials(actor.email);
    const candidate = async (fixture: typeof a) => {
      const organizationId = fixture.id;
      await admin.db.insert(schema.professionalProfiles).values({ organizationId, membershipId: fixture.membershipId });
      await admin.db.insert(schema.professionalHours).values({
        organizationId, membershipId: fixture.membershipId, weekday: 1, opensAt: '09:00', closesAt: '15:00',
      });
      const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId, name: 'Medicina', key: 'medicina' }).returning();
      const [service] = await admin.db.insert(schema.services).values({
        organizationId, specialtyId: required(specialty?.id), name: 'Consulta', key: 'consulta', durationMinutes: 30,
      }).returning();
      const [patient] = await admin.db.insert(schema.patients).values({
        organizationId, name: 'Paciente Sintético ' + fixture.slug, creationKey: randomUUID(),
      }).returning();
      const base = '/api/organizations/' + organizationId + '/agenda';
      const serviceId = required(service?.id);
      const professionalId = fixture.membershipId;
      const linked = await server.inject({ method: 'POST', url: base + '/links', headers, payload: { serviceId, professionalId } });
      expect(linked.statusCode, linked.payload).toBe(200);
      const query = new URLSearchParams({ day, professionalId, serviceId });
      const availability = await server.inject({ url: base + '/slots?' + query, headers });
      expect(availability.statusCode, availability.payload).toBe(200);
      const available = availability.json<{ startsAt: string; endsAt: string }[]>();
      expect(available[0]?.startsAt).toBe(day + 'T12:00:00.000Z');
      return { base, organizationId, patientId: required(patient?.id), serviceId, professionalId, available };
    };

    const first = await candidate(a);
    const second = await candidate(b);
    await appDb.db.transaction(async (tx) => {
      await setActor(tx, actorId);
      await setOrganization(tx, a.id);
      const own = await tx.execute(sql`select * from vista_private.agenda_work_hours(${a.id}, 1)`);
      expect(own.rows).toHaveLength(1);
      const otherContext = await tx.execute(sql`select * from vista_private.agenda_work_hours(${b.id}, 1)`);
      expect(otherContext.rows).toHaveLength(0);
      await setActor(tx, receptionist);
      expect((await tx.execute(sql`select * from vista_private.agenda_work_hours(${a.id}, 1)`)).rows).toHaveLength(0);
    });
    const candidates = [first, second];
    const payload = candidates.map((item) => ({
      day, startsAt: required(item.available[0]?.startsAt), patientId: item.patientId, serviceId: item.serviceId,
      professionalId: item.professionalId, creationKey: randomUUID(),
    }));
    const attempts = await Promise.all(candidates.map((item, index) => server.inject({
      method: 'POST', url: item.base + '/appointments', headers, payload: payload[index],
    })));
    expect(attempts.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    const winnerIndex = attempts.findIndex((response) => response.statusCode === 200);
    const winner = candidates[winnerIndex];
    const loser = candidates[1 - winnerIndex];
    const booked = attempts[winnerIndex]?.json<{ id: string; startsAt: string }>();
    if (!winner || !loser || !booked) throw new Error('Agendamento vencedor não identificado.');
    expect(attempts[1 - winnerIndex]?.payload).not.toContain(a.name);
    expect(attempts[1 - winnerIndex]?.payload).not.toContain(b.name);

    await expect(admin.db.insert(schema.appointments).values({
      organizationId: loser.organizationId, patientId: loser.patientId, professionalId: loser.professionalId,
      professionalUserId: actorId, serviceId: loser.serviceId, serviceLabel: 'Consulta',
      startsAt: new Date(booked.startsAt), endsAt: new Date(required(loser.available[0]?.endsAt)), creationKey: randomUUID(),
    })).rejects.toMatchObject({ cause: { code: '23P01' } });

    const proposed = await server.inject({
      method: 'POST', url: '/api/organizations/' + winner.organizationId + '/clinic/schedule-changes', headers,
      payload: { weekday: 1, opensAt: '10:00', closesAt: '15:00', reason: 'Teste de conflito com paciente confirmado' },
    });
    expect(proposed.statusCode, proposed.payload).toBe(200);
    const denied = await server.inject({
      method: 'PATCH', url: '/api/organizations/' + winner.organizationId + '/clinic/schedule-changes/' + proposed.json<{ id: string }>().id,
      headers, payload: { decision: 'approved' },
    });
    expect(denied.statusCode, denied.payload).toBe(409);

    const moved = await server.inject({
      method: 'POST', url: winner.base + '/appointments/' + booked.id + '/reschedule',
      headers, payload: { day, startsAt: required(winner.available[1]?.startsAt) },
    });
    expect(moved.statusCode, moved.payload).toBe(200);
    const cancelled = await server.inject({
      method: 'POST', url: winner.base + '/appointments/' + booked.id + '/cancel', headers, payload: { reason: 'Cancelamento de teste' },
    });
    expect(cancelled.statusCode, cancelled.payload).toBe(200);
    const history = await admin.db.select().from(schema.appointmentHistory)
      .where(eq(schema.appointmentHistory.appointmentId, booked.id)).orderBy(schema.appointmentHistory.recordedAt);
    expect(history.map((event) => event.action)).toEqual(['booked', 'rescheduled', 'cancelled']);
    const insurance = '/api/organizations/' + winner.organizationId + '/insurance';
    await admin.db.insert(schema.clinicSettings).values({ organizationId: winner.organizationId, careMode: 'both' });
    const provider = await server.inject({
      method: 'POST', url: insurance + '/providers', headers, payload: { name: 'Operadora Sintética' },
    });
    expect(provider.statusCode, provider.payload).toBe(200);
    const plan = await server.inject({
      method: 'POST', url: insurance + '/plans', headers, payload: { name: 'Plano de demonstração', providerId: provider.json<{ id: string }>().id },
    });
    expect(plan.statusCode, plan.payload).toBe(200);
    const insurancePlanId = plan.json<{ id: string }>().id;
    const terms = await server.inject({
      method: 'PUT', url: insurance + '/eligibility', headers, payload: {
        planId: insurancePlanId, serviceId: winner.serviceId, professionalId: winner.professionalId,
        amountCents: 15_400, expectedDays: 42, authorizationRequired: true, active: true,
      },
    });
    expect(terms.statusCode, terms.payload).toBe(200);
    const insuranceBooking = {
      day, startsAt: booked.startsAt, professionalId: winner.professionalId, serviceId: winner.serviceId,
      patientId: winner.patientId, insurancePlanId, eligibilityVerified: true, creationKey: randomUUID(),
    };
    const missingAuthorization = await server.inject({
      method: 'POST', url: winner.base + '/appointments', headers, payload: insuranceBooking,
    });
    expect(missingAuthorization.statusCode).toBe(409);
    const covered = await server.inject({
      method: 'POST', url: winner.base + '/appointments', headers, payload: { ...insuranceBooking, authorizationRef: 'SINTETICA-01' },
    });
    expect(covered.statusCode, covered.payload).toBe(200);
    const coveredId = covered.json<{ id: string }>().id;
    const [persisted] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, coveredId));
    expect(persisted).toMatchObject({ insurancePlanId, insuranceAmountCents: 15_400, insuranceExpectedDays: 42 });
    expect((await server.inject({
      method: 'POST', url: winner.base + '/appointments/' + coveredId + '/cancel', headers, payload: { reason: 'Cancelamento de teste' },
    })).statusCode).toBe(200);
    const block = await server.inject({
      method: 'POST', url: winner.base + '/blocks', headers, payload: { day, professionalId: null, reason: 'Recesso de teste' },
    });
    expect(block.statusCode, block.payload).toBe(200);
    const query = new URLSearchParams({ day, professionalId: winner.professionalId, serviceId: winner.serviceId });
    expect((await server.inject({ url: winner.base + '/slots?' + query, headers })).json()).toEqual([]);
  });
});

describe('reserva pública', () => {
  it('publica apenas pares escolhidos, mantém a reserva pendente, aprova e expira sem expor dados pessoais', async () => {
    const actor = { name: 'Agendamento Público Integração', email: 'publico-' + randomUUID() + '@vista-demo.test' };
    const actorId = await fixtureIdentity(admin.db, auth, actor, password);
    const clinic = await createClinicFixture(admin.db, actorId);
    const organizationId = clinic.id;
    const headers = await credentials(actor.email);
    await admin.db.insert(schema.clinicSettings).values({ organizationId, step: 7, completedAt: new Date(), approval: 'manual' });
    await admin.db.insert(schema.professionalProfiles).values({ organizationId, membershipId: clinic.membershipId });
    await admin.db.insert(schema.professionalHours).values({
      organizationId, membershipId: clinic.membershipId, weekday: 1, opensAt: '09:00', closesAt: '15:00',
    });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId, name: 'Medicina', key: 'medicina' }).returning();
    const items = await admin.db.insert(schema.services).values(['Público teste', 'Privado teste'].map((name) => ({
      organizationId, specialtyId: required(specialty?.id), name, key: name, durationMinutes: 30,
    }))).returning();
    const serviceId = required(items[0]?.id);
    const privateService = required(items[1]?.id);
    for (const item of items) await admin.db.insert(schema.professionalServices).values({
      organizationId, professionalId: clinic.membershipId, serviceId: item.id,
    });
    const staff = '/api/organizations/' + organizationId;
    const publicPath = '/api/public/clinics/' + clinic.slug;
    const remoteAddress = '198.19.' + randomInt(0, 256) + '.' + randomInt(1, 255);
    expect((await server.inject({ url: publicPath, remoteAddress })).statusCode).toBe(404);
    await admin.db.update(schema.clinicSettings).set({ accentColor: '#176b78' }).where(eq(schema.clinicSettings.organizationId, organizationId));
    const published = await server.inject({
      method: 'PUT', url: staff + '/public-booking', headers, payload: {
        active: true, minimumNoticeMinutes: 120, selfServiceCutoffHours: 48,
        selected: [{ professionalId: clinic.membershipId, serviceId }],
      },
    });
    expect(published.statusCode, published.payload).toBe(200);
    const catalog = await server.inject({ url: publicPath, remoteAddress });
    expect(catalog.statusCode, catalog.payload).toBe(200);
    expect(catalog.json()).toMatchObject({ services: [{ serviceId, service: 'Público teste' }], branding: { accentColor: '#176b78', logoImage: null } });
    const day = nextWeekday(1);
    const unavailable = await server.inject({
      url: publicPath + '/slots?' + new URLSearchParams({ day, professionalId: clinic.membershipId, serviceId: privateService }), remoteAddress,
    });
    expect(unavailable.json()).toEqual([]);
    const list = () => server.inject({
      url: publicPath + '/slots?' + new URLSearchParams({ day, professionalId: clinic.membershipId, serviceId }), remoteAddress,
    });
    const available = (await list()).json<{ startsAt: string }[]>()[0];
    const input = {
      day, startsAt: required(available?.startsAt), professionalId: clinic.membershipId, serviceId,
      name: 'Visitante Sintético', phone: '(00) 90000-0000', email: 'visitante@vista-demo.test', creationKey: randomUUID(),
    };
    const book = (payload: typeof input) => server.inject({
      method: 'POST', url: publicPath + '/appointments', remoteAddress, headers: { origin }, payload,
    });
    const created = await book(input);
    expect(created.statusCode, created.payload).toBe(200);
    const guest = created.json<{ status: string; manageToken: string }>();
    expect(guest.status).toBe('pending');
    expect((await book(input)).json()).toMatchObject({ manageToken: guest.manageToken });
    expect((await list()).json()).not.toContainEqual(expect.objectContaining({ startsAt: input.startsAt }));
    const [pending] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.creationKey, input.creationKey));
    expect(pending?.manageHash).not.toBe(guest.manageToken);
    expect(pending?.approvalDeadline).toBeInstanceOf(Date);
    const managed = await server.inject({
      method: 'POST', url: '/api/public/reservations/view', headers: { origin }, remoteAddress, payload: { token: guest.manageToken },
    });
    expect(managed.json()).toMatchObject({ status: 'pending', canCancel: true });
    expect(managed.payload).not.toContain(input.name);
    expect(managed.payload).not.toContain(actorId);
    const approved = await server.inject({
      method: 'POST', url: staff + '/agenda/appointments/' + required(pending?.id) + '/approve', headers, payload: {},
    });
    expect(approved.statusCode, approved.payload).toBe(200);
    expect(approved.json()).toMatchObject({ status: 'confirmed' });
    const subscription = await server.inject({
      method: 'POST', url: '/api/public/reservations/whatsapp', remoteAddress, headers: { origin },
      payload: { token: guest.manageToken, allowed: true },
    });
    expect(subscription.statusCode, subscription.payload).toBe(200);
    for (let retry = 0; retry < 2; retry++) {
      const presence = await server.inject({
        method: 'POST', url: '/api/public/reservations/attendance', remoteAddress, headers: { origin }, payload: { token: guest.manageToken },
      });
      expect(presence.statusCode, presence.payload).toBe(200);
    }
    const acknowledgments = await admin.db.select().from(schema.appointmentHistory)
      .where(and(eq(schema.appointmentHistory.appointmentId, required(pending?.id)), eq(schema.appointmentHistory.action, 'attendance_confirmed')));
    expect(acknowledgments).toHaveLength(1);
    const { rows: ready } = await admin.db.execute(sql`select count(*)::int as count from outbox_event where completed_at is null and failed_at is null and available_at <= clock_timestamp()`);
    for (let iteration = 0; iteration <= Number(ready[0]?.count); iteration++) {
      if (await processEvent(worker.db) === 'idle') break;
    }
    const messages = await server.inject({ url: staff + '/public-booking/simulated-messages', headers });
    expect(messages.statusCode, messages.payload).toBe(200);
    expect(messages.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'simulated', type: 'appointment.whatsapp_opt_in', recipient: '•••0000' }),
    ]));
    expect(messages.payload).not.toContain(input.name);
    expect(messages.payload).not.toContain(input.phone);
    const otherSlots = await server.inject({
      method: 'POST', url: '/api/public/reservations/slots', remoteAddress, headers: { origin }, payload: { token: guest.manageToken, day },
    });
    expect(otherSlots.statusCode, otherSlots.payload).toBe(200);
    const otherStart = required(otherSlots.json<{ startsAt: string }[]>()[0]?.startsAt);
    const moved = await server.inject({
      method: 'POST', url: '/api/public/reservations/move', remoteAddress, headers: { origin },
      payload: { token: guest.manageToken, day, startsAt: otherStart },
    });
    expect(moved.statusCode, moved.payload).toBe(200);
    const cancelled = await server.inject({
      method: 'POST', url: '/api/public/reservations/cancel', headers: { origin }, remoteAddress, payload: { token: guest.manageToken },
    });
    expect(cancelled.statusCode, cancelled.payload).toBe(200);
    const fresh = { ...input, creationKey: randomUUID() };
    expect((await book(fresh)).statusCode).toBe(200);
    await admin.db.update(schema.appointments).set({ approvalDeadline: new Date(0) }).where(eq(schema.appointments.creationKey, fresh.creationKey));
    await expirePublicReservations(worker.db);
    const [expired] = await admin.db.select({ status: schema.appointments.status }).from(schema.appointments)
      .where(eq(schema.appointments.creationKey, fresh.creationKey));
    expect(expired?.status).toBe('expired');
    await admin.db.update(schema.clinicSettings).set({ approval: 'automatic' }).where(eq(schema.clinicSettings.organizationId, organizationId));
    const automatic = await book({ ...input, creationKey: randomUUID() });
    expect(automatic.statusCode, automatic.payload).toBe(200);
    expect(automatic.json()).toMatchObject({ status: 'confirmed', approvalDeadline: null });
    const deadline = await admin.pool.query<{ expected: Date }>(
      "SELECT vista_private.public_approval_deadline($1, '2025-01-06T07:00:00Z'::timestamptz) AS expected", [organizationId],
    );
    expect(deadline.rows[0]?.expected.toISOString()).toBe('2025-01-06T13:00:00.000Z');
  });
});

describe('lista de espera transacional', () => {
  async function scenario(strategy: 'chronological' | 'simultaneous') {
    const actor = { name: 'Lista de Espera Integração', email: 'espera-' + randomUUID() + '@vista-demo.test' };
    const actorId = await fixtureIdentity(admin.db, auth, actor, password);
    const clinic = await createClinicFixture(admin.db, actorId);
    const organizationId = clinic.id;
    const root = '/api/organizations/' + clinic.id;
    const headers = await credentials(actor.email);
    const day = nextWeekday(1);
    const remoteAddress = '198.19.' + randomInt(0, 256) + '.' + randomInt(1, 255);
    await admin.db.insert(schema.professionalProfiles).values({ organizationId, membershipId: clinic.membershipId });
    await admin.db.insert(schema.professionalHours).values({
      organizationId, membershipId: clinic.membershipId, weekday: 1, opensAt: '09:00', closesAt: '16:00',
    });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId, name: 'Medicina', key: 'medicina' }).returning();
    const [service] = await admin.db.insert(schema.services).values({
      organizationId, specialtyId: required(specialty?.id), name: 'Consulta de teste', key: 'consulta', durationMinutes: 30,
    }).returning();
    const serviceId = required(service?.id);
    await admin.db.insert(schema.professionalServices).values({ organizationId, professionalId: clinic.membershipId, serviceId });
    const setup = await server.inject({
      method: 'PUT', url: root + '/waitlist/settings', headers,
      payload: { active: true, strategy, responseMinutes: 30, minimumNoticeMinutes: 120 },
    });
    expect(setup.statusCode, setup.payload).toBe(200);

    async function book(hour: number) {
      const [patient] = await admin.db.insert(schema.patients).values({
        organizationId, name: 'Paciente Sintético ' + hour, creationKey: randomUUID(),
      }).returning();
      const result = await server.inject({
        method: 'POST', url: root + '/agenda/appointments', headers, payload: {
          day, startsAt: day + 'T' + String(hour + 3).padStart(2, '0') + ':00:00.000Z',
          patientId: required(patient?.id), serviceId, professionalId: clinic.membershipId, creationKey: randomUUID(),
        },
      });
      expect(result.statusCode, result.payload).toBe(200);
      return result.json<{ id: string; startsAt: string }>();
    }

    async function join(appointmentId: string, time: string) {
      const result = await server.inject({
        method: 'POST', url: root + '/waitlist', headers, payload: { appointmentId, day, time },
      });
      expect(result.statusCode, result.payload).toBe(200);
      return result.json<{ id: string }>().id;
    }

    async function cancel(appointmentId: string) {
      const result = await server.inject({
        method: 'POST', url: root + '/agenda/appointments/' + appointmentId + '/cancel', headers, payload: { reason: 'Vaga de teste liberada' },
      });
      expect(result.statusCode, result.payload).toBe(200);
    }

    async function list() {
      const result = await server.inject({ url: root + '/waitlist', headers });
      expect(result.statusCode, result.payload).toBe(200);
      return result.json<{ offers: { id: string; entryId: string; token: string }[] }>().offers;
    }

    const accept = (token: string) => server.inject({
      method: 'POST', url: '/api/public/offers/accept', headers: { origin }, payload: { token }, remoteAddress,
    });
    return { clinic, book, join, cancel, list, accept };
  }

  async function distribute() {
    for (let index = 0; index < 100; index++) {
      if (await distributeWaitlist(worker.db) === -1) return;
    }
    throw new Error('A lista de espera não atingiu estado ocioso.');
  }

  it('tem um vencedor no aceite simultâneo e republica o horário anterior', async () => {
    const queue = await scenario('simultaneous');
    const occupied = await queue.book(9);
    const first = await queue.book(10);
    const second = await queue.book(11);
    const chainedFromFirst = await queue.book(12);
    const chainedFromSecond = await queue.book(13);
    const candidateIds = [await queue.join(first.id, '09:00'), await queue.join(second.id, '09:00')];
    const chainIds = [await queue.join(chainedFromFirst.id, '10:00'), await queue.join(chainedFromSecond.id, '11:00')];
    expect(await queue.list()).toEqual([]);
    await queue.cancel(occupied.id);
    await distribute();
    const offers = await queue.list();
    expect(offers.map((offer) => offer.entryId).sort()).toEqual(candidateIds.sort());
    const responses = await Promise.all(offers.map((offer) => queue.accept(offer.token)));
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    const winner = offers[responses.findIndex((response) => response.statusCode === 200)];
    expect((await queue.accept(required(winner?.token))).statusCode).toBe(200);
    const current = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId, queue.clinic.id));
    const moved = current.filter((item) => [first.id, second.id].includes(item.id) && item.startsAt.toISOString() === occupied.startsAt);
    expect(moved).toHaveLength(1);
    const unchanged = moved[0]?.id === first.id ? second : first;
    expect(current.find((item) => item.id === unchanged.id)?.startsAt.toISOString()).toBe(unchanged.startsAt);
    await distribute();
    const chain = await queue.list();
    expect(chain).toHaveLength(1);
    expect(chain[0]?.entryId).toBe(moved[0]?.id === first.id ? chainIds[0] : chainIds[1]);
  });

  it('recusa o aceite expirado, conserva o horário original e avança para o próximo na fila', async () => {
    const queue = await scenario('chronological');
    const occupied = await queue.book(9);
    const first = await queue.book(10);
    const second = await queue.book(11);
    const firstEntry = await queue.join(first.id, '09:00');
    const secondEntry = await queue.join(second.id, '09:00');
    await queue.cancel(occupied.id);
    await distribute();
    const [offer] = await queue.list();
    expect(offer?.entryId).toBe(firstEntry);
    const [changed] = await admin.db.update(schema.waitlistOffers).set({ createdAt: new Date(0), expiresAt: new Date(1) })
      .where(eq(schema.waitlistOffers.id, required(offer?.id))).returning();
    expect((await queue.accept(required(offer?.token))).statusCode).toBe(409);
    const [appointment] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, first.id));
    expect(appointment?.startsAt.toISOString()).toBe(first.startsAt);
    await admin.db.update(schema.waitlistOpportunities).set({ nextRunAt: new Date(0) })
      .where(eq(schema.waitlistOpportunities.id, required(changed?.opportunityId)));
    await distribute();
    const [following] = await queue.list();
    expect(following?.entryId).toBe(secondEntry);
    expect((await queue.accept(required(following?.token))).statusCode).toBe(200);
  });
});

describe('recepção e retornos', () => {
  it('registra chegada idempotente, limita a fila, conclui e agenda retorno apenas depois da confirmação', async () => {
    const clinician = { name: 'Profissional Recepção Integração', email: 'recepcao-' + randomUUID() + '@vista-demo.test' };
    const clinicianId = await fixtureIdentity(admin.db, auth, clinician, password);
    const clinic = await createClinicFixture(admin.db, clinicianId);
    const organizationId = clinic.id;
    const root = '/api/organizations/' + organizationId;
    const [role] = await admin.db.insert(schema.roles).values({ organizationId, code: 'reception', name: 'Recepção' }).returning();
    const [member] = await admin.db.insert(schema.memberships).values({ organizationId, userId: receptionist }).returning();
    const roleId = required(role?.id);
    await admin.db.insert(schema.membershipRoles).values({ organizationId, membershipId: required(member?.id), roleId });
    await admin.db.insert(schema.rolePermissions).values([
      organizationPermissions.view, organizationPermissions.receptionView, organizationPermissions.receptionCheckIn,
      organizationPermissions.agendaManage, organizationPermissions.patientRead,
    ].map((permission) => ({ organizationId, roleId, permission })));
    await admin.db.insert(schema.professionalProfiles).values({ organizationId, membershipId: clinic.membershipId });
    await admin.db.insert(schema.professionalHours).values({
      organizationId, membershipId: clinic.membershipId, weekday: 1, opensAt: '09:00', closesAt: '16:00',
    });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId, name: 'Medicina', key: 'medicina' }).returning();
    const [service] = await admin.db.insert(schema.services).values({
      organizationId, specialtyId: required(specialty?.id), name: 'Consulta', key: 'consulta', durationMinutes: 30, priceCents: 10_000,
    }).returning();
    const serviceId = required(service?.id);
    await admin.db.insert(schema.professionalServices).values({ organizationId, professionalId: clinic.membershipId, serviceId });
    const [patient] = await admin.db.insert(schema.patients).values({ organizationId, name: 'Paciente de Recepção', creationKey: randomUUID() }).returning();
    const appointmentTimes = await admin.pool.query<{ start: Date; end: Date; recommended: string }>(
      "SELECT ((statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + time '12:00') AT TIME ZONE 'America/Sao_Paulo' AS start,"
      + " ((statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + time '12:30') AT TIME ZONE 'America/Sao_Paulo' AS end,"
      + " ((statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + interval '3 months')::date::text AS recommended",
    );
    const times = appointmentTimes.rows[0];
    if (!times) throw new Error('Horário demonstrativo ausente.');
    const [booking] = await admin.db.insert(schema.appointments).values({
      organizationId, patientId: required(patient?.id), professionalId: clinic.membershipId, professionalUserId: clinicianId,
      serviceId, serviceLabel: 'Consulta', startsAt: times.start, endsAt: times.end, creationKey: randomUUID(),
    }).returning();
    const appointmentId = required(booking?.id);
    const desk = await credentials(demo.receptionist.email);
    const medical = await credentials(clinician.email);
    const outside = await credentials(demo.operator.email);
    const url = root + '/reception';
    expect((await server.inject({ url, headers: outside })).statusCode).toBe(404);
    const queue = await server.inject({ url, headers: desk });
    expect(queue.statusCode, queue.payload).toBe(200);
    expect(queue.json()).toMatchObject({ rows: [{ id: appointmentId, stage: 'expected' }] });

    expect((await server.inject({ url: url + '?own=1', headers: medical })).json()).toMatchObject({
      canCheckIn: false, canAttend: true, rows: [{ id: appointmentId, own_booked: true }],
    });
    expect((await server.inject({ url: url + '?own=1', headers: desk })).json()).toMatchObject({ canCheckIn: false, rows: [] });
    expect((await server.inject({ url: url + '?own=1', headers: outside })).statusCode).toBe(404);

    const address = await server.listen({ host: '127.0.0.1', port: 0 });
    const controller = new AbortController();
    try {
      const streamed = await fetch(address + url + '/stream', { headers: medical, signal: controller.signal });
      expect(streamed.status).toBe(200);
      expect(streamed.headers.get('content-type')).toContain('text/event-stream');
      const stream = streamed.body?.getReader();
      if (!stream) throw new Error('Conexão SSE ausente.');
      expect(new TextDecoder().decode((await stream.read()).value)).toContain('connected');
      const arrival = { method: 'POST' as const, url: url + '/' + appointmentId + '/arrival', headers: desk, payload: {} };
      const arrivals = await Promise.all([server.inject(arrival), server.inject(arrival)]);
      for (const response of arrivals) expect(response.statusCode, response.payload).toBe(200);
      const entry = new TextDecoder().decode((await stream.read()).value);
      expect(entry).toContain('event: reception');
      expect(entry).toContain('reception.arrived');
      expect(entry).not.toContain('Paciente de Recepção');
    } finally {
      controller.abort();
    }
    expect((await server.inject({ url: url + '/notices', headers: medical })).json()).toEqual([
      expect.objectContaining({ event: 'reception.arrived' }),
    ]);
    expect((await server.inject({ url: url + '/notices', headers: outside })).statusCode).toBe(404);
    await expect(admin.db.update(schema.appointments).set({ status: 'cancelled' })
      .where(eq(schema.appointments.id, appointmentId))).rejects.toMatchObject({ cause: { constraint: 'reception_booking_in_progress' } });
    expect((await server.inject({ method: 'POST', url: url + '/' + appointmentId + '/start', headers: desk })).statusCode).toBe(403);
    const started = await server.inject({ method: 'POST', url: url + '/' + appointmentId + '/start', headers: medical });
    expect(started.statusCode, started.payload).toBe(200);
    const finish = {
      method: 'POST' as const, url: url + '/' + appointmentId + '/complete', headers: medical,
      payload: { return: { unit: 'months', span: 3, billing: 'review', minutes: 30, examReview: true } },
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      const finished = await server.inject(finish);
      expect(finished.statusCode, finished.payload).toBe(200);
    }
    const finalQueue = await server.inject({ url, headers: desk });
    expect(finalQueue.json()).toMatchObject({ rows: [{ id: appointmentId, stage: 'completed' }] });
    const financial = await server.inject({ url: root + '/finance', headers: medical });
    expect(financial.statusCode, financial.payload).toBe(200);
    expect(financial.json()).toMatchObject({ items: [{ appointmentId, amountCents: 10_000, receivedCents: 0, balanceCents: 10_000 }] });
    const finance = financial.json<{ today: string; items: { id: string }[] }>();
    const charge = root + '/finance/' + required(finance.items[0]?.id);
    expect((await server.inject({ url: charge, headers: desk })).statusCode).toBe(403);
    const firstPayment = { amountCents: 4_500, method: 'Pix', effectiveDate: finance.today, creationKey: randomUUID() };
    const firstReceipt = {
      method: 'POST' as const, url: charge + '/receipt', headers: medical, payload: firstPayment,
    };
    const payments = await Promise.all([server.inject(firstReceipt), server.inject(firstReceipt)]);
    for (const response of payments) expect(response.statusCode, response.payload).toBe(200);
    expect(payments[0]?.json()).toEqual(payments[1]?.json());
    const part = await server.inject({ url: root + '/finance', headers: medical });
    expect(part.json()).toMatchObject({ items: [{ receivedCents: 4_500, balanceCents: 5_500 }] });
    const remaining = await server.inject({
      ...firstReceipt, payload: { ...firstPayment, amountCents: 5_500, creationKey: randomUUID() },
    });
    expect(remaining.statusCode, remaining.payload).toBe(200);
    const complete = await server.inject({ url: root + '/finance', headers: medical });
    expect(complete.json()).toMatchObject({ items: [{ receivedCents: 10_000, balanceCents: 0 }] });
    const refund = await server.inject({
      method: 'POST', url: charge + '/refund', headers: medical, payload: {
        amountCents: 1_000, receiptId: remaining.json<{ id: string }>().id, reason: 'Correção de teste',
        effectiveDate: finance.today, creationKey: randomUUID(),
      },
    });
    expect(refund.statusCode, refund.payload).toBe(200);
    const discount = await server.inject({
      method: 'PUT', url: charge + '/price', headers: medical, payload: { amountCents: 9_000, reason: 'Ajuste de teste' },
    });
    expect(discount.statusCode, discount.payload).toBe(200);
    const corrected = await server.inject({ url: root + '/finance', headers: medical });
    expect(corrected.json()).toMatchObject({ items: [{ receivedCents: 9_000, balanceCents: 0, expectedCents: 10_000, amountCents: 9_000 }] });
    const returns = await server.inject({ url: url + '/returns', headers: desk });
    expect(returns.statusCode, returns.payload).toBe(200);
    expect(returns.json()).toMatchObject({ rows: [{ targetDate: times.recommended, appointmentId: null, billing: 'review', examReview: true }] });
    const followUp = returns.json<{ rows: { id: string }[] }>().rows[0];
    const day = nextWeekday(1);
    const book = {
      method: 'POST' as const, url: url + '/returns/' + required(followUp?.id) + '/book', headers: desk,
      payload: { day, serviceId, startsAt: day + 'T12:00:00.000Z' },
    };
    const confirmations = await Promise.all([server.inject(book), server.inject(book)]);
    for (const response of confirmations) expect(response.statusCode, response.payload).toBe(200);
    expect(confirmations[0]?.json()).toEqual(confirmations[1]?.json());
  });
});
describe('comunicação, relatórios e auditoria', () => {
  it('restringe histórico e notificações aos participantes mesmo para o proprietário', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const organizationId = clinic.id;
    const staff = { name: 'Equipe Chat', email: 'chat-' + randomUUID() + '@vista-demo.test' };
    const staffId = await fixtureIdentity(admin.db, auth, staff, password);
    const [role] = await admin.db.insert(schema.roles).values({ organizationId, code: 'reception', name: 'Recepção' }).returning();
    const roleId = required(role?.id);
    await admin.db.insert(schema.rolePermissions).values([organizationPermissions.view, organizationPermissions.chatUse]
      .map((permission) => ({ organizationId, roleId, permission })));
    for (const userId of [staffId, receptionist]) {
      const [member] = await admin.db.insert(schema.memberships).values({ organizationId, userId }).returning();
      await admin.db.insert(schema.membershipRoles).values({ organizationId, membershipId: required(member?.id), roleId });
    }

    const sender = await credentials(staff.email);
    const receiver = await credentials(demo.receptionist.email);
    const owner = await credentials(demo.professional.email);
    const root = '/api/organizations/' + organizationId;
    const creation = { method: 'POST' as const, url: root + '/chat', headers: sender, payload: { people: [receptionist], title: null } };
    const [first, second] = await Promise.all([server.inject(creation), server.inject(creation)]);
    expect(first.statusCode, first.payload).toBe(200);
    expect(second.json()).toEqual(first.json());
    const id = first.json<{ id: string }>().id;
    const history = root + '/chat/' + id;
    const write = { method: 'POST' as const, url: history, headers: sender, payload: { message: 'Confirma a escala da manhã?', key: randomUUID() } };
    const [saved, repeated] = await Promise.all([server.inject(write), server.inject(write)]);
    expect(saved.statusCode, saved.payload).toBe(200);
    expect(repeated.json()).toEqual(saved.json());
    expect((await server.inject({ url: history, headers: owner })).statusCode).toBe(404);
    expect((await server.inject({ url: root + '/chat', headers: owner })).json()).toMatchObject({ threads: [] });
    const read = await server.inject({ url: history + '?query=escala', headers: receiver });
    expect(read.statusCode, read.payload).toBe(200);
    expect(read.json()).toMatchObject({ entries: [{ message: write.payload.message }], before: null });
    const { entries } = read.json<{ entries: { sequence: number }[] }>();
    expect((await server.inject({ url: root + '/chat', headers: receiver })).json()).toMatchObject({ threads: [{ id, unread: 1 }] });
    const acknowledged = await server.inject({ method: 'PATCH', url: history + '/read', headers: receiver, payload: { through: entries[0]?.sequence } });
    expect(acknowledged.statusCode, acknowledged.payload).toBe(200);
    expect((await server.inject({ url: root + '/chat', headers: receiver })).json()).toMatchObject({ threads: [{ id, unread: 0 }] });

    const url = root + '/notices';
    const owned = await server.inject({ url: url + '?category=chat', headers: receiver });
    expect(owned.json()).toMatchObject({ unread: 1, entries: [{ resourceId: id, event: 'chat.message' }] });
    expect((await server.inject({ url, headers: owner })).json()).toMatchObject({ unread: 0, entries: [] });
    const noticeId = owned.json<{ entries: { id: string }[] }>().entries[0]?.id;
    await server.inject({ method: 'PATCH', url: url + '/read', headers: owner, payload: { id: noticeId } });
    expect((await server.inject({ url, headers: receiver })).json()).toMatchObject({ unread: 1 });
    await server.inject({ method: 'PATCH', url: url + '/read', headers: receiver, payload: { id: noticeId } });
    expect((await server.inject({ url, headers: receiver })).json()).toMatchObject({ unread: 0 });
    const prefs = await server.inject({ method: 'PATCH', url: url + '/preferences', headers: receiver, payload: { category: 'chat', toast: false } });
    expect(prefs.statusCode, prefs.payload).toBe(200);
    expect((await server.inject({ url, headers: receiver })).json()).toMatchObject({ preferences: [{ category: 'chat', toast: false }] });

    const cross = await server.inject({ url: '/api/organizations/' + missFortune + '/chat/' + id, headers: owner });
    expect(cross.statusCode).toBe(404);
    expect((await server.inject({ url: root + '/audit', headers: receiver })).statusCode).toBe(403);
  });

  it('fecha competência em fuso local, mantém versões e protege as três exportações', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const organizationId = clinic.id;
    const { rows: [dates] } = await admin.pool.query<{ month: string; start: Date; boundary: Date }>(`
      SELECT ((date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date)::text as month,
      (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month') at time zone 'America/Sao_Paulo' as start,
      date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' as boundary
    `);
    if (!dates) throw new Error('Fixture sem competência.');
    await admin.db.update(schema.organizations).set({ createdAt: dates.start }).where(eq(schema.organizations.id, organizationId));
    await admin.db.insert(schema.patients).values([
      { organizationId, name: 'Inclusão sintética', creationKey: randomUUID(), createdAt: dates.start },
      { organizationId, name: 'Próxima competência', creationKey: randomUUID(), createdAt: dates.boundary },
    ]);
    const scope = '/api/organizations/' + organizationId;
    const url = scope + '/reports';
    const headers = await credentials(demo.professional.email);
    const outside = await credentials(demo.operator.email);
    // Build this fixture's period explicitly: the global scheduler can have an
    // arbitrary backlog from other synthetic clinics in the shared test DB.
    const { rows: [generated] } = await admin.db.execute<{ id: string | null }>(sql`
      select vista_private.build_monthly_report(${organizationId}, ${dates.month}, null, ${randomUUID()}) as id`);
    expect(generated?.id).toBeTruthy();
    const read = await server.inject({ url, headers });
    expect(read.statusCode, read.payload).toBe(200);
    const { entries } = read.json<{ entries: { id: string; period: string }[] }>();
    const reportId = required(entries.find((entry) => entry.period === dates.month)?.id);
    expect(read.json()).toMatchObject({ entries: [{ id: reportId, revision: 1, metrics: { newPatients: 1, billedCents: 0, receivedCents: 0 } }] });
    await processMonthlyReport(worker.db);
    expect((await server.inject({ url, headers })).json<{ entries: unknown[] }>().entries).toHaveLength(1);
    for (const [format, magic] of [['pdf', '%PDF'], ['xlsx', 'PK'], ['csv', 'Vista Saúde']] as const) {
      const file = await server.inject({ url: url + '/' + reportId + '/' + format, headers });
      expect(file.statusCode, file.payload).toBe(200);
      expect(file.body).toContain(magic);
      expect(file.headers['cache-control']).toBe('no-store');
      expect((await server.inject({ url: url + '/' + reportId + '/' + format, headers: outside })).statusCode).toBe(404);
    }
    const wrongTenant = await server.inject({ url: '/api/organizations/' + cali + '/reports/' + reportId + '/csv', headers });
    expect(wrongTenant.statusCode).toBe(404);
    const revision = await server.inject({
      method: 'POST', url, headers, payload: { period: dates.month, reason: 'Revisão de integração' },
    });
    expect(revision.statusCode, revision.payload).toBe(200);
    expect((await server.inject({ url, headers })).json()).toMatchObject({ entries: [{ revision: 2 }, { revision: 1 }] });
    const audit = await server.inject({ url: scope + '/audit', headers });
    expect(audit.statusCode, audit.payload).toBe(200);
    expect(audit.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'report.generated', actorKind: 'system' }),
      expect.objectContaining({ action: 'report.exported', resourceId: reportId }),
      expect.objectContaining({ action: 'report.rebuilt', actorKind: 'account' }),
    ]));
  });
});
describe('administração comercial', () => {
  it('encontra e mantém selecionado um estabelecimento além do limite inicial sem ampliar o acesso clínico', async () => {
    const [operator] = await admin.db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, demo.operator.email));
    const prefix = randomUUID();
    await expect(admin.db.transaction(async (tx) => {
      const candidates = await tx.insert(schema.organizations).values(Array.from({ length: 502 }, (_, index) => ({
        name: index === 501 ? 'zzzzzz limite selecionado' : '000 limite ' + index,
        slug: 'limite-' + prefix + '-' + index, category: 'clinica_pequena' as const, timeZone: 'America/Sao_Paulo',
      }))).returning({ id: schema.organizations.id });
      const target = required(candidates[501]?.id);
      await setActor(tx, required(operator?.id));
      const original = await tx.execute<{ value: { organizations: { id: string }[] } }>(sql`select vista_private.platform_summary() as value`);
      expect(original.rows[0]?.value.organizations.some((entry) => entry.id === target)).toBe(false);
      const selected = await tx.execute<{ value: { organizations: { id: string }[]; truncated: boolean } }>(sql`select vista_private.platform_summary_filtered('', ${target}) as value`);
      expect(selected.rows[0]?.value.organizations[0]?.id).toBe(target);
      expect(selected.rows[0]?.value.truncated).toBe(true);
      const searched = await tx.execute<{ value: { organizations: { id: string }[] } }>(sql`select vista_private.platform_summary_filtered(${prefix + '-501'}, null) as value`);
      expect(searched.rows[0]?.value.organizations.map((entry) => entry.id)).toEqual([target]);
      await setActor(tx, professional);
      expect((await tx.execute<{ value: unknown }>(sql`select vista_private.platform_summary_filtered('', ${target}) as value`)).rows[0]?.value).toBeNull();
      throw new Error('fixture-rollback');
    })).rejects.toThrow('fixture-rollback');
  });

  it('ativa produto, limita recursos, separa pagamentos e permite recuperação somente ao proprietário', async () => {
    const operator = await credentials(demo.operator.email);
    const owner = await credentials(demo.professional.email);
    const outside = await credentials(demo.receptionist.email);
    const root = '/api/platform';
    expect((await server.inject({ url: root, headers: owner })).statusCode).toBe(403);
    const allowed = await server.inject({ url: root, headers: operator });
    expect(allowed.statusCode, allowed.payload).toBe(200);
    expect(allowed.json()).toMatchObject({ products: expect.arrayContaining([expect.objectContaining({ code: 'vista-saude' }),
      expect.objectContaining({ code: 'vista-finance' })]), queue: { pending: expect.any(Number), failed: expect.any(Number) } });
    const control = root + '/control';
    expect((await server.inject({ url: control, headers: owner })).statusCode).toBe(403);
    expect((await server.inject({ url: control, headers: outside })).statusCode).toBe(403);
    const overview = await server.inject({ url: control, headers: operator });
    expect(overview.statusCode, overview.payload).toBe(200);
    expect(overview.json()).toMatchObject({ organizations: { total: expect.any(Number) },
      products: expect.arrayContaining([expect.objectContaining({ code: 'vista-saude' })]),
      queue: { pending: expect.any(Number), scheduled: expect.any(Number), delayed: expect.any(Number) } });

    const creation = await server.inject({ method: 'POST', url: root + '/organizations', headers: operator, payload: {
      name: 'Clínica Comercial Sintética', slug: 'comercial-' + randomUUID(), ownerEmail: demo.professional.email,
      category: 'clinica_pequena', timeZone: 'America/Sao_Paulo',
    } });
    expect(creation.statusCode, creation.payload).toBe(200);
    const id = creation.json<{ id: string }>().id;
    const commercial = root + '/organizations/' + id;
    const clinic = '/api/organizations/' + id;
    const change = async (payload: object, code = 200) => {
      const response = await server.inject({ method: 'POST', url: commercial, headers: operator, payload });
      expect(response.statusCode, response.payload).toBe(code);
      return response.json<{ id: string }>().id;
    };
    const activation = { type: 'organization', category: 'autonomo_plus', status: 'active' };
    await change(activation, 409);
    expect((await server.inject({ url: clinic + '/clinic', headers: owner })).statusCode).toBe(404);
    expect((await server.inject({ url: clinic + '/subscription', headers: owner })).statusCode).toBe(200);
    expect((await server.inject({ url: clinic + '/subscription', headers: operator })).statusCode).toBe(404);

    const terms = { type: 'contract', contractId: null, status: 'active', enabled: true,
      startsAt: '2025-01-01T03:00:00.000Z', endsAt: null, implementationCents: 20000,
      monthlyCents: 15000, discountCents: 1500, notes: null };
    const contract = await change({ ...terms, product: 'vista-saude' });
    await change({ ...terms, product: 'vista-finance', enabled: false });
    await change(activation);
    expect((await server.inject({ url: clinic + '/clinic', headers: owner })).statusCode).toBe(200);
    expect((await server.inject({ url: clinic + '/clinic', headers: operator })).statusCode).toBe(404);
    const tenantList = await server.inject({ url: '/api/organizations', headers: owner });
    expect(tenantList.json()).toContainEqual(expect.objectContaining({ id, products: ['vista-saude'], canManageSubscription: true }));

    await change({ type: 'limits', users: 1, professionals: 1 });
    const limited = await server.inject({ method: 'POST', url: clinic + '/invitations', headers: owner,
      payload: { email: demo.receptionist.email, role: 'reception' } });
    expect(limited.statusCode, limited.payload).toBe(200);
    const invite = limited.json<{ id: string }>().id;
    const denied = await server.inject({ method: 'POST', url: '/api/account/invitations/' + invite + '/accept', headers: outside });
    expect(denied.statusCode, denied.payload).toBe(409);
    await change({ type: 'limits', users: 2, professionals: 1 });
    expect((await server.inject({ method: 'POST', url: '/api/account/invitations/' + invite + '/accept', headers: outside })).statusCode).toBe(200);

    await change({ type: 'feature', name: 'staff-chat', enabled: false });
    expect((await server.inject({ url: clinic + '/chat', headers: owner })).statusCode).toBe(403);
    expect((await server.inject({ url: clinic + '/clinic', headers: owner })).json()).toMatchObject({ canUseChat: false });
    await change({ type: 'feature', name: 'staff-chat', enabled: true });
    expect((await server.inject({ url: clinic + '/chat', headers: owner })).statusCode).toBe(200);

    const payment = { type: 'payment', contractId: contract, product: 'vista-saude', amountCents: 13500,
      kind: 'monthly', effectiveDate: '2025-01-08', reference: 'Recibo sintético', key: randomUUID() };
    const receipts = await Promise.all([change(payment), change(payment)]);
    expect(receipts[0]).toBe(receipts[1]);
    const support = await server.inject({ method: 'POST', url: clinic + '/subscription/support', headers: owner,
      payload: { title: 'Ajuste comercial de demonstração' } });
    expect(support.statusCode, support.payload).toBe(200);
    await change({ type: 'support', ticketId: support.json<{ id: string }>().id });
    const details = await server.inject({ url: commercial, headers: operator });
    expect(details.statusCode, details.payload).toBe(200);
    expect(details.json()).toMatchObject({ contracts: expect.arrayContaining([expect.objectContaining({ id: contract, monthlyCents: 15000 })]),
      payments: [{ id: receipts[0], amountCents: 13500 }], support: [{ status: 'resolved' }] });
    const search = (headers: typeof operator, section: string, extra: object = {}) => server.inject({
      method: 'POST', url: control + '/search', headers, payload: { section, page: 1, organizationId: id, ...extra },
    });
    expect((await search(owner, 'contracts')).statusCode).toBe(403);
    expect((await search(outside, 'audit')).statusCode).toBe(403);
    expect((await search(operator, 'patients')).statusCode).toBe(400);
    for (const [section, expected] of [['contracts', 2], ['payments', 1], ['support', 1]] as const) {
      const page = await search(operator, section);
      expect(page.statusCode, page.payload).toBe(200);
      expect(page.json()).toMatchObject({ pageInfo: { page: 1, matched: expected, hasNext: false },
        items: expect.arrayContaining([expect.objectContaining({ organizationId: id })]) });
    }
    const empty = await search(operator, 'contracts', { search: 'nenhum-registro-' + randomUUID() });
    expect(empty.json()).toMatchObject({ items: [], pageInfo: { matched: 0, hasNext: false } });
    const auditPage = await search(operator, 'audit');
    expect(auditPage.statusCode, auditPage.payload).toBe(200);
    expect(auditPage.json().pageInfo.matched).toBeGreaterThan(0);
    expect((await server.inject({ url: clinic + '/finance', headers: owner })).json()).toMatchObject({ items: [] });
    await admin.db.insert(schema.patients).values({ organizationId: id, name: 'Paciente Sintético Comercial', creationKey: randomUUID() });
    await change({ ...activation, status: 'suspended' });
    expect((await server.inject({ url: clinic + '/patients', headers: owner })).statusCode).toBe(404);
    const exportUrl = clinic + '/subscription/export?dataset=patients';
    const file = await server.inject({ url: exportUrl, headers: owner });
    expect(file.statusCode, file.payload).toBe(200);
    expect(file.json()).toMatchObject({ entries: [{ name: 'Paciente Sintético Comercial' }], next: null });
    expect((await server.inject({ url: exportUrl, headers: outside })).statusCode).toBe(404);
    expect((await server.inject({ url: exportUrl, headers: operator })).statusCode).toBe(404);
  });
});
describe('fila de Web Push', () => {
  it('só enfileira o destinatário de uma sessão vigente e desiste ao revogar o vínculo', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const headers = await credentials(demo.professional.email);
    const identity = await auth.api.getSession({ headers: new Headers(headers) });
    const session = required(identity?.session.id);
    const url = '/api/organizations/' + clinic.id + '/notices/push';
    const state = await server.inject({ url, headers });
    expect(state.json()).toEqual({ configured: false, active: false });
    const endpoint = 'https://fcm.googleapis.com/fcm/send/sintetico-' + randomUUID();
    expect(isPushProvider(endpoint)).toBe(true);
    expect(isPushProvider('https://fcm.googleapis.com.evil.test/token')).toBe(false);
    expect(isPushProvider('https://fcm.googleapis.com@127.0.0.1/token')).toBe(false);
    expect(isPushProvider('https://fcm.googleapis.com:8000/token')).toBe(false);
    const subscription = { endpoint, keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } };
    await expect(changePushStatus(appDb.db, receptionist, clinic.id, session, subscription)).rejects.toThrow();
    await expect(changePushStatus(appDb.db, professional, clinic.id, session, subscription)).resolves.toEqual({ active: true });
    await expect(readPushStatus(appDb.db, professional, clinic.id, session)).resolves.toBe(true);
    const notice = {
      organizationId: clinic.id, userId: professional, category: 'agenda', event: 'appointment.booked', resourceId: randomUUID(), sourceId: randomUUID(),
    };
    await admin.db.insert(schema.staffNotices).values({ ...notice, userId: receptionist });
    expect(await claimPush(worker.db)).toBeUndefined();
    await admin.db.insert(schema.staffNotices).values(notice);
    const parallel = await Promise.all([claimPush(worker.db), claimPush(worker.db)]);
    expect(parallel.filter(Boolean)).toHaveLength(1);
    const job = parallel.find(Boolean);
    expect(job?.subscription).toEqual(subscription);
    await finishPush(worker.db, required(job?.id), required(job?.lease), 'sent');
    await admin.db.insert(schema.staffNotices).values({ ...notice, sourceId: randomUUID() });
    await admin.db.update(schema.memberships).set({ status: 'inactive' }).where(eq(schema.memberships.id, clinic.membershipId));
    expect(await claimPush(worker.db)).toBeUndefined();
    expect((await server.inject({ method: 'POST', url: '/api/auth/sign-out', headers })).statusCode).toBe(200);
    expect(await admin.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.sessionId, session))).toEqual([]);
  });
});
describe('consolidação da agenda e da equipe', () => {
  it('aplica exceções, intervalos e folga entre atendimentos no PostgreSQL', async () => {
    const account = { name: 'Horários Integração', email: 'horario-' + randomUUID() + '@vista-demo.test' };
    const actor = await fixtureIdentity(admin.db, auth, account, password);
    const clinic = await createClinicFixture(admin.db, actor);
    const org = clinic.id;
    const headers = await credentials(account.email);
    const root = '/api/organizations/' + org;
    await admin.db.insert(schema.professionalProfiles).values({ organizationId: org, membershipId: clinic.membershipId });
    await admin.db.insert(schema.professionalHours).values({ organizationId: org, membershipId: clinic.membershipId,
      weekday: 1, opensAt: '09:00', closesAt: '13:00' });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId: org, name: 'Medicina', key: 'medicina' }).returning();
    const [service] = await admin.db.insert(schema.services).values({ organizationId: org, specialtyId: required(specialty?.id),
      name: 'Consulta', key: 'consulta', durationMinutes: 30 }).returning();
    const [patient] = await admin.db.insert(schema.patients).values({ organizationId: org, name: 'Paciente Sintético Horários',
      creationKey: randomUUID() }).returning();
    await admin.db.insert(schema.professionalServices).values({ organizationId: org, professionalId: clinic.membershipId,
      serviceId: required(service?.id), publicEnabled: true });
    const profile = { name: 'Horários Sintéticos', timeZone: 'America/Sao_Paulo', email: null, phone: null, address: null, accentColor: '#006877',
      opensAt: '09:00', closesAt: '17:00', bufferMinutes: 15, careMode: 'particular', approval: 'automatic', scheduleChanges: 'review' };
    const profileVersion = (await server.inject({ url: root + '/clinic/settings', headers })).json<{ version: string }>().version;
    const changed = await server.inject({ method: 'PUT', url: root + '/clinic/settings', headers, payload: { ...profile, expectedVersion: profileVersion } });
    expect(changed.statusCode, changed.payload).toBe(200);
    const monday = nextWeekday(1);
    const tuesday = nextWeekday(2);
    const slots = async (day: string) => (await server.inject({ headers, url: root + '/agenda/slots?day=' + day
      + '&professionalId=' + clinic.membershipId + '&serviceId=' + service?.id })).json<{ startsAt: string }[]>();
    const windows = root + '/agenda/windows';
    const createWindow = (payload: object) => server.inject({ method: 'POST', headers, url: windows, payload });
    const recurring = await createWindow({ type: 'block', weekday: 1, day: null, professionalId: null,
      beginsAt: '09:45', endsAt: '10:30', reason: 'Intervalo semanal' });
    expect(recurring.statusCode, recurring.payload).toBe(200);
    expect((await slots(monday)).map((entry) => entry.startsAt.slice(11, 16))).toEqual(['12:00', '13:30', '14:15', '15:00']);
    const exceptional = await createWindow({ type: 'hours', weekday: null, day: tuesday, professionalId: clinic.membershipId,
      beginsAt: '10:00', endsAt: '12:00', reason: 'Horário excepcional' });
    expect(exceptional.statusCode, exceptional.payload).toBe(200);
    const available = await slots(tuesday);
    expect(available.map((entry) => entry.startsAt.slice(11, 16))).toEqual(['13:00', '13:45', '14:30']);
    const booking = await server.inject({ method: 'POST', headers, url: root + '/agenda/appointments', payload: {
      day: tuesday, startsAt: required(available[0]?.startsAt), serviceId: service?.id, professionalId: clinic.membershipId,
      patientId: patient?.id, creationKey: randomUUID(),
    } });
    expect(booking.statusCode, booking.payload).toBe(200);
    const [recorded] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, booking.json<{ id: string }>().id));
    expect(recorded?.bufferMinutes).toBe(15);
    if (!recorded) throw new Error('Reserva de teste ausente.');
    await expect(admin.db.insert(schema.appointments).values({ ...recorded, id: randomUUID(), creationKey: randomUUID(),
      startsAt: recorded.endsAt, endsAt: new Date(recorded.endsAt.getTime() + 30 * 60_000) }))
      .rejects.toMatchObject({ cause: { code: '23P01' } });
    const conflict = await createWindow({ type: 'block', weekday: null, day: tuesday, professionalId: null,
      beginsAt: '10:00', endsAt: '10:30', reason: 'Conflito de teste' });
    expect(conflict.statusCode, conflict.payload).toBe(409);
    const remove = await server.inject({ method: 'DELETE', headers, url: windows + '/' + exceptional.json<{ id: string }>().id });
    expect(remove.statusCode, remove.payload).toBe(409);
    const context = await server.inject({ method: 'POST', headers, url: root + '/clinic/context', payload: { event: 'opened' } });
    expect(context.statusCode, context.payload).toBe(200);
    const audit = await server.inject({ url: root + '/audit', headers });
    expect(audit.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'clinic.context.opened' }), expect.objectContaining({ action: 'clinic.settings.updated' }),
    ]));
  });

  it('delega um cargo por convite, revoga vínculo e protege poderes reservados', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const owner = await credentials(demo.professional.email);
    const visitor = await credentials(demo.receptionist.email);
    const root = '/api/organizations/' + clinic.id;
    expect((await server.inject({ url: root + '/team', headers: visitor })).statusCode).toBe(404);
    const grant = await server.inject({ method: 'PUT', url: root + '/team/roles', headers: owner, payload: {
      id: null, name: 'Recepção clínica sintética', permissions: [organizationPermissions.patientRead],
    } });
    expect(grant.statusCode, grant.payload).toBe(200);
    const roleId = grant.json<{ id: string }>().id;
    const team = await server.inject({ url: root + '/team', headers: owner });
    const data = team.json<{ roles: { id: string; code: string }[]; members: { id: string }[] }>();
    const role = data.roles.find((entry) => entry.id === roleId);
    const forbidden = await server.inject({ method: 'PUT', url: root + '/team/roles', headers: owner, payload: {
      id: null, name: 'Elevação indevida', permissions: [organizationPermissions.teamManage],
    } });
    expect(forbidden.statusCode, forbidden.payload).toBe(409);
    const noContext = await appDb.db.transaction(async (tx) => {
      await setActor(tx, professional);
      return tx.execute(sql`select vista_private.clinic_save_role(${clinic.id},null,'Sem contexto',array[]::text[],${randomUUID()}) as value`);
    });
    expect(noContext.rows).toEqual([{ value: null }]);
    const invitation = await server.inject({ method: 'POST', url: root + '/invitations', headers: owner,
      payload: { email: demo.receptionist.email, role: role?.code } });
    expect(invitation.statusCode, invitation.payload).toBe(200);
    const accepted = await server.inject({ method: 'POST', headers: visitor,
      url: '/api/account/invitations/' + invitation.json<{ id: string }>().id + '/accept' });
    expect(accepted.statusCode, accepted.payload).toBe(200);
    expect((await server.inject({ url: root + '/team', headers: visitor })).statusCode).toBe(403);
    const updated = await server.inject({ url: root + '/team', headers: owner });
    const member = updated.json<{ members: { id: string; email: string; roles: string[] }[] }>().members
      .find((item) => item.email === demo.receptionist.email);
    expect(member?.roles).toContain(roleId);
    const edit = (id: string) => server.inject({ method: 'PUT', url: root + '/team/members/' + id, headers: owner,
      payload: { active: false, professional: false, roles: [roleId] } });
    expect((await edit(required(data.members[0]?.id))).statusCode).toBe(409);
    expect((await edit(required(member?.id))).statusCode).toBe(200);
    expect((await server.inject({ url: root + '/clinic', headers: visitor })).statusCode).toBe(404);
  });
});

describe('verificações de aceitação da V1', () => {
  it('fecha fevereiro comum e bissexto, mês de 30 dias e dezembro no fuso da clínica', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const headers = await credentials(demo.professional.email);
    const url = '/api/organizations/' + clinic.id + '/reports';
    await admin.db.update(schema.organizations).set({ createdAt: new Date('2023-01-01T03:00:00Z') })
      .where(eq(schema.organizations.id, clinic.id));
    const months = [
      ['2023-02-01', '2023-02-28T23:59:59-03:00', '2023-03-01T00:00:00-03:00'],
      ['2024-02-01', '2024-02-29T23:59:59-03:00', '2024-03-01T00:00:00-03:00'],
      ['2024-04-01', '2024-04-30T23:59:59-03:00', '2024-05-01T00:00:00-03:00'],
      ['2024-12-01', '2024-12-31T23:59:59-03:00', '2025-01-01T00:00:00-03:00'],
    ] as const;
    try {
      for (const [period, inside, outside] of months) {
        await admin.db.insert(schema.patients).values([
          { organizationId: clinic.id, name: 'Dentro do mês', createdAt: new Date(inside), creationKey: randomUUID() },
          { organizationId: clinic.id, name: 'No mês seguinte', createdAt: new Date(outside), creationKey: randomUUID() },
        ]);
        const result = await server.inject({ method: 'POST', url, headers, payload: { period, reason: 'Verificação de limite civil' } });
        expect(result.statusCode, result.payload).toBe(200);
      }
      const response = await server.inject({ url, headers });
      const rows = response.json<{ entries: { period: string; metrics: { newPatients: number } }[] }>().entries;
      expect(rows.map((entry) => [entry.period, entry.metrics.newPatients])).toEqual(months.toReversed().map(([period]) => [period, 1]));
    } finally {
      await admin.db.update(schema.organizations).set({ createdAt: clinic.createdAt }).where(eq(schema.organizations.id, clinic.id));
    }
  });

  it('conclui atendimento de convênio, registra o faturamento e reconhece caixa na data do recebimento', async () => {
    const clinician = { name: 'Profissional Convênio Integração', email: 'fatura-' + randomUUID() + '@vista-demo.test' };
    const clinicianId = await fixtureIdentity(admin.db, auth, clinician, password);
    const clinic = await createClinicFixture(admin.db, clinicianId);
    const organizationId = clinic.id;
    const headers = await credentials(clinician.email);
    const root = '/api/organizations/' + organizationId;
    await admin.db.insert(schema.professionalProfiles).values({ organizationId, membershipId: clinic.membershipId });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId, name: 'Medicina', key: 'medicina' }).returning();
    const [service] = await admin.db.insert(schema.services).values({ organizationId, specialtyId: required(specialty?.id),
      name: 'Consulta', key: 'consulta', durationMinutes: 30, priceCents: 15500 }).returning();
    const serviceId = required(service?.id);
    await admin.db.insert(schema.professionalServices).values({ organizationId, professionalId: clinic.membershipId, serviceId });
    const [provider] = await admin.db.insert(schema.insuranceProviders).values({ organizationId, name: 'Operadora Teste', key: 'operadora' }).returning();
    const [plan] = await admin.db.insert(schema.insurancePlans).values({ organizationId, providerId: required(provider?.id),
      name: 'Plano Teste', key: 'plano' }).returning();
    const [patient] = await admin.db.insert(schema.patients).values({ organizationId, name: 'Paciente de teste', creationKey: randomUUID() }).returning();
    const today = await admin.pool.query<{ day: string; instant: Date }>(`
      select (now() at time zone 'America/Sao_Paulo')::date::text as day,
        date_trunc('day', now(), 'America/Sao_Paulo') + interval '9 hours' as instant
    `);
    const civil = today.rows[0];
    if (!civil) throw new Error('Data de atendimento ausente.');
    const [appointment] = await admin.db.insert(schema.appointments).values({ organizationId, patientId: required(patient?.id), serviceId,
      serviceLabel: 'Consulta', professionalId: clinic.membershipId, professionalUserId: clinicianId, startsAt: civil.instant,
      endsAt: new Date(civil.instant.getTime() + 30 * 60_000), creationKey: randomUUID(), insurancePlanId: required(plan?.id),
      insuranceAmountCents: 9800, insuranceExpectedDays: 30 }).returning();
    const id = required(appointment?.id);
    for (const action of ['arrival', 'start', 'complete']) {
      const response = await server.inject({ method: 'POST', url: root + '/reception/' + id + '/' + action, headers,
        payload: action === 'complete' ? { return: null } : {} });
      expect(response.statusCode, response.payload).toBe(200);
    }
    const initial = await server.inject({ url: root + '/finance', headers });
    expect(initial.json()).toMatchObject({ items: [{ payer: 'insurance', claimStage: 'unbilled', amountCents: 9800, receivedCents: 0 }] });
    const charge = root + '/finance/' + required(initial.json<{ items: { id: string }[] }>().items[0]?.id);
    const claim = await server.inject({ method: 'PUT', url: charge + '/claim', headers, payload: {
      stage: 'sent', reference: 'FAT-SINTETICA', reason: 'Faturamento sintético',
    } });
    expect(claim.statusCode, claim.payload).toBe(200);
    expect((await server.inject({ url: root + '/finance', headers })).json()).toMatchObject({
      items: [{ claimStage: 'sent', receivedCents: 0, balanceCents: 9800 }],
    });
    const receipt = await server.inject({ method: 'POST', url: charge + '/receipt', headers, payload: {
      amountCents: 9800, method: 'Transferência', effectiveDate: civil.day, creationKey: randomUUID(),
    } });
    expect(receipt.statusCode, receipt.payload).toBe(200);
    expect((await server.inject({ url: root + '/finance', headers })).json()).toMatchObject({
      items: [{ receivedCents: 9800, balanceCents: 0 }],
    });
  });

  it('aplica somente a proposta aprovada de duração, intervalo ou ausência e mantém histórico', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const organizationId = clinic.id;
    const headers = await credentials(demo.professional.email);
    const outsider = await credentials(demo.receptionist.email);
    const url = '/api/organizations/' + organizationId + '/clinic/availability-changes';
    await admin.db.insert(schema.professionalProfiles).values({ organizationId, membershipId: clinic.membershipId });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId, name: 'Medicina', key: 'medicina' }).returning();
    const [service] = await admin.db.insert(schema.services).values({ organizationId, specialtyId: required(specialty?.id),
      name: 'Consulta', key: 'consulta', durationMinutes: 30 }).returning();
    const serviceId = required(service?.id);
    await admin.db.insert(schema.professionalServices).values({ organizationId, professionalId: clinic.membershipId, serviceId });
    const propose = async (payload: object) => {
      const response = await server.inject({ method: 'POST', url, headers, payload });
      expect(response.statusCode, response.payload).toBe(200);
      return response.json<{ id: string }>().id;
    };
    const progression = { kind: 'duration', serviceId, minutes: 50, reason: 'Mudança sintética de duração' };
    const id = await propose(progression);
    expect(await propose(progression)).toBe(id);
    const [pending] = await admin.db.select().from(schema.availabilityRequests).where(eq(schema.availabilityRequests.id, id));
    expect(pending).toMatchObject({ status: 'pending', previousMinutes: 30 });
    expect((await server.inject({ method: 'PATCH', headers: outsider, url: url + '/' + id, payload: { decision: 'approved' } })).statusCode).toBe(404);
    const decide = async (target: string, decision: 'approved' | 'rejected') => {
      const response = await server.inject({ method: 'PATCH', headers, url: url + '/' + target, payload: { decision } });
      expect(response.statusCode, response.payload).toBe(200);
    };
    await decide(id, 'approved');
    const [link] = await admin.db.select().from(schema.professionalServices).where(eq(schema.professionalServices.organizationId, organizationId));
    expect(link?.durationMinutes).toBe(50);
    const rest = await propose({ kind: 'break', weekday: 1, day: null, beginsAt: '12:00', endsAt: '13:00', reason: 'Almoço sintético' });
    await decide(rest, 'approved');
    expect(await admin.db.select().from(schema.scheduleWindows).where(eq(schema.scheduleWindows.organizationId, organizationId)))
      .toMatchObject([{ professionalId: clinic.membershipId, weekday: 1 }]);
    const day = nextWeekday(1);
    const absence = await propose({ kind: 'absence', day, through: day, reason: 'Ausência sintética' });
    await decide(absence, 'rejected');
    expect(await admin.db.select().from(schema.scheduleBlocks).where(eq(schema.scheduleBlocks.organizationId, organizationId))).toEqual([]);
    expect((await server.inject({ url, headers })).json()).toMatchObject({ entries: expect.arrayContaining([
      expect.objectContaining({ id, status: 'approved' }), expect.objectContaining({ id: absence, status: 'rejected' }),
    ]) });
  });
});

describe('Pacientes Pro Aurora', () => {
  it('pagina e ordena globalmente mais de 50 pacientes e restringe busca à clínica', async () => {
    const clinic = await createClinicFixture(admin.db, professional);
    const other = await createClinicFixture(admin.db, professional);
    const baseDate = Date.now() - 100_000;
    await admin.db.insert(schema.patients).values(Array.from({ length: 61 }, (_, index) => ({
      organizationId: clinic.id, name: 'Cadastro Aurora ' + String(index).padStart(3, '0'),
      externalCode: 'AUR-' + index, email: String(index).padStart(3, '0') + '@aurora.test',
      phone: '+550099900' + String(index).padStart(4, '0'), creationKey: randomUUID(),
      createdAt: new Date(baseDate + index * 1000),
    })));
    await admin.db.insert(schema.patients).values({ organizationId: other.id, name: 'Cadastro Aurora Sigiloso',
      email: 'sigiloso@aurora.test', creationKey: randomUUID() });
    const headers = await credentials(demo.professional.email);
    const url = '/api/organizations/' + clinic.id + '/patients/search';
    type Result = { items: { id: string; name: string; email: string }[]; hasNext: boolean };
    const list = async (page: number, sort = 'name', search = '') => {
      const response = await server.inject({ method: 'POST', url, headers, payload: { page, sort, search } });
      expect(response.statusCode, response.payload).toBe(200);
      return response.json<Result>();
    };
    const first = await list(1), second = await list(2);
    expect(first.items).toHaveLength(50); expect(first.hasNext).toBe(true);
    expect(second.items).toHaveLength(11); expect(second.hasNext).toBe(false);
    expect(new Set([...first.items, ...second.items].map(item => item.id)).size).toBe(61);
    expect(first.items[0]?.name).toBe('Cadastro Aurora 000');
    expect(second.items.at(-1)?.name).toBe('Cadastro Aurora 060');
    expect((await list(1, 'name-desc')).items[0]?.name).toBe('Cadastro Aurora 060');
    expect((await list(1, 'recent')).items[0]?.name).toBe('Cadastro Aurora 060');
    expect((await list(1, 'name', '060@aurora.test')).items).toHaveLength(1);
    expect((await list(1, 'name', '+55 00 99900-0060')).items).toHaveLength(1);
    expect((await list(1, 'name', 'sigiloso')).items).toEqual([]);
    expect((await list(1, 'name', '%')).items).toEqual([]);
    expect((await server.inject({ method: 'POST', url, headers, payload: { sort: 'name;drop' } })).statusCode).toBe(400);
  });
});
