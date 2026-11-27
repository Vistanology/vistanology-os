import { randomInt, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import { appConfig, claimEvent, connect, createAuth, databaseConfig, localDirectory, processEvent, setActor, setOrganization, vistaSaude } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import * as schema from '../packages/foundation/src/schema.js';
import { demo, demoCredentials, seedDemo } from '../packages/foundation/src/seed.js';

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
const server = createServer({ db: appDb.db, auth, origin: settings.APP_ORIGIN });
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
    } finally {
      await admin.db.update(schema.entitlements).set({ status: 'active' }).where(eq(schema.entitlements.organizationId, cali));
      await admin.db.update(schema.memberships).set({ status: 'active' }).where(and(
        eq(schema.memberships.organizationId, missFortune), eq(schema.memberships.userId, professional),
      ));
    }
  });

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
    expect((await server.inject({ url: '/api/organizations/' + cali, headers })).json()).toMatchObject({ canInvite: false });
    expect((await server.inject({ url: '/api/organizations/' + missFortune, headers })).statusCode).toBe(404);
    const audits = await admin.db.select().from(schema.auditEvents).where(and(
      eq(schema.auditEvents.resourceId, valid.id), eq(schema.auditEvents.action, 'organization.invite-accepted'),
    ));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.actorId).toBe(recipient.user.id);
  });
});
