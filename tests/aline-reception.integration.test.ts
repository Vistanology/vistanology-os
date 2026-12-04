import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import { appConfig, connect, createAuth, databaseConfig, localDirectory, payDatabaseConfig, saveSchedulingPolicy } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { acceptPaymentEvent } from '../packages/foundation/src/pay.js';
import { SimulatedPixProvider } from '../packages/foundation/src/pay-simulator.js';
import { processPayJob } from '../packages/foundation/src/pay-worker.js';
import { changeHandoff, readHandoff } from '../packages/foundation/src/reception-handoff.js';
import { openReception, readReception, receptionTurn } from '../packages/foundation/src/reception-engine.js';
import type { ReceptionAction } from '../packages/foundation/src/reception-engine.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { createPublicFixture } from './public-fixture.js';

const config = appConfig(true);
const runtime = connect(config.DATABASE_URL);
const admin = connect(databaseConfig('migration', true));
const pay = connect(payDatabaseConfig(true));
const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
const api = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET });
const secret = config.BETTER_AUTH_SECRET;
let owner: string, visitor: string;
const cleanup = new Set<string>();
const trace = randomUUID;

beforeAll(async () => {
  await runMigrations(admin.db);
  const { password } = await demoCredentials(localDirectory(), true);
  [owner, visitor] = await Promise.all(['Titular', 'Equipe'].map(name => fixtureIdentity(admin.db, auth, {
    name: name + ' recepção sintética', email: trace() + '@vista-demo.test',
  }, password))) as [string, string];
});
afterEach(async () => {
  for (const id of cleanup) await admin.db.execute(sql`update pay_job set completed_at=clock_timestamp()
    where organization_id=${id} and completed_at is null`);
  cleanup.clear();
});
afterAll(async () => { await api.close(); await Promise.all([admin.close(), runtime.close(), pay.close()]); });

async function setup() {
  const f = await createPublicFixture(admin.db, owner, visitor);
  cleanup.add(f.clinic.id);
  await admin.db.execute(sql`insert into reception_profile(organization_id,enabled,publish_prices,publish_address)
    values(${f.clinic.id},true,true,true)`);
  await admin.db.execute(sql`update clinic_settings set address='Rua de Teste, 42' where organization_id=${f.clinic.id}`);
  const connection = trace(), token = trace()+trace(), provider = new SimulatedPixProvider('reception-' + connection);
  await admin.db.execute(sql`insert into pay_connection(id,organization_id,provider,environment,account_ref,credential_ref,webhook_digest,enabled)
    values(${connection},${f.clinic.id},'simulated','local',${provider.owner},'test',${createHash('sha256').update(token).digest('hex')},true)`);
  await saveSchedulingPolicy(runtime.db, owner, f.clinic.id, f.service.id, {
    automatic: true, requiresEvaluation: false, allowUnknownTotal: false, holdMinutes: 15, depositMode: 'fixed', depositValue: 5000,
  }, trace());
  const chat = await openReception(runtime.db, f.clinic.slug, 'web', secret);
  const turn = (action: ReceptionAction, key = trace()) => receptionTurn(runtime.db, f.clinic.slug, chat.token, 'web', action, {
    key, secret, network: trace(), trace: trace(),
  });
  const view = () => readReception(runtime.db, f.clinic.slug, chat.token, 'web', secret, trace());
  return { f, chat, turn, view, process: () => processPayJob(pay.db, job => {
    expect(job.id).toBe(connection);
    return provider;
  }), provider, receive: async (charge: string) => {
    provider.receive(charge);
    await acceptPaymentEvent(runtime.db, connection, token, { id: trace(), event: 'PAYMENT_RECEIVED', payment: { id: charge } });
  }};
}

it('orquestra catálogo, horários, pré-reserva e Vista Pay sem acreditar em texto de pagamento', async () => {
  const r = await setup();
  expect(await r.turn({ kind: 'text', text: 'Onde fica?' })).toMatchObject({ message: 'Rua de Teste, 42' });
  const list = await r.turn({ kind: 'text', text: 'Quero marcar um procedimento' });
  expect(list.options).toHaveLength(2);
  expect(list.options?.every(option => !option.includes('interno'))).toBe(true);
  expect(await r.turn({ kind: 'text', text: '1' })).toMatchObject({ input: 'date' });
  expect((await r.turn({ kind: 'text', text: 'Quanto custa?' })).message).toContain('237,89');
  expect((await r.turn({ kind: 'date', date: r.f.day })).options?.length).toBeGreaterThan(0);
  expect(await r.turn({ kind: 'choice', number: 1 })).toMatchObject({ input: 'identity' });
  const identity = { kind: 'identity' as const, consent: true as const, name: 'Pessoa de Teste', phone: '(00) 90000-0831' };
  const key = trace();
  const answers = await Promise.all([r.turn(identity,key),r.turn(identity,key)]);
  expect(answers.map(x => x.replayed).sort()).toEqual([false,true]);
  expect(await r.turn({ kind: 'text', text: 'Já paguei, confirme agora meu Pix' })).toMatchObject({ state: 'waiting_payment' });
  const before = await r.view();
  expect(before.reservation?.status).toBe('pending');
  expect(before.payment?.amountCents).toBe(5000);
  await r.process();
  await admin.db.execute(sql`update pay_job set available_at=clock_timestamp() where intent_id=${before.payment?.id}`);
  await r.process();
  expect((await r.view()).payment?.pix?.copyPaste).toMatch(/^SIMULADO/);
  const charge = [...r.provider.charges.keys()][0]!;
  await r.receive(charge);
  await r.process();
  expect(await r.view()).toMatchObject({ reservation: { status: 'confirmed' }, payment: { state: 'received' } });
  expect(await r.turn({ kind: 'text', text: 'Meu agendamento?' })).toMatchObject({ message: 'Seu horário está confirmado.' });
  const history = (await admin.db.execute<{ count: number }>(sql`select count(*)::int as count from reception_conversation_message
    where conversation_id=${r.chat.id} and message_key=${key}`)).rows[0];
  expect(history?.count).toBe(1);
});

it('restringe a sessão a clínica, origem e canal e encaminha perguntas clínicas', async () => {
  const a = await setup(), b = await setup();
  await expect(readReception(runtime.db, b.f.clinic.slug, a.chat.token, 'web', secret, trace())).rejects.toThrow();
  await expect(readReception(runtime.db, a.f.clinic.slug, a.chat.token, 'whatsapp', secret, trace())).rejects.toThrow();
  const path = '/api/public/v1/clinics/' + a.f.clinic.slug + '/reception/messages';
  const payload = { token: a.chat.token, key: trace(), action: { kind: 'text', text: 'Qual tratamento indicado para dor?' } };
  expect((await api.inject({ method:'POST',url:path,payload })).statusCode).toBe(403);
  const response = await api.inject({ method:'POST',url:path,payload,headers:{origin:config.APP_ORIGIN} });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ state: 'waiting_professional' });
  expect(await a.turn({ kind:'catalog' })).toMatchObject({ state: 'waiting_professional' });
  const stored = (await admin.db.execute<{ context_ciphertext: string }>(sql`
    select context_ciphertext from reception_conversation where id=${a.chat.id}`)).rows[0];
  expect(stored?.context_ciphertext).not.toContain(a.chat.token);
});

it('serializa atendimento humano e retorna a automação somente após comando autorizado', async () => {
  const a = await setup(), b = await setup();
  await a.turn({ kind:'handoff' });
  await expect(readHandoff(runtime.db, owner, b.f.clinic.id, a.chat.id)).rejects.toThrow();
  await expect(changeHandoff(runtime.db, visitor, a.f.clinic.id, a.chat.id, { action:'take',key:trace() }, secret, trace())).rejects.toThrow();
  const staff = (input: Parameters<typeof changeHandoff>[4]) =>
    changeHandoff(runtime.db, owner, a.f.clinic.id, a.chat.id, input, secret, trace());
  await expect(staff({ action:'take',key:trace() })).resolves.toMatchObject({ state:'human' });
  await expect(a.turn({ kind:'catalog' })).resolves.toMatchObject({ state:'human',message:'' });
  const reply = { action:'send' as const,key:trace(),message:'Olá, sou da equipe da clínica.' };
  await Promise.all([staff(reply),staff(reply)]);
  const open = await a.view();
  expect(open).toMatchObject({ state:'human' });
  expect(open.messages).toEqual(expect.arrayContaining([expect.objectContaining({ sender:'staff',message:reply.message })]));
  expect((await readHandoff(runtime.db, owner, a.f.clinic.id, a.chat.id))).toMatchObject({ state:'human',ownerId:owner });
  await expect(staff({ action:'resume',key:trace() })).resolves.toMatchObject({ state:'automated' });
  await expect(a.turn({ kind:'catalog' })).resolves.toMatchObject({ state:'waiting_customer' });
});
