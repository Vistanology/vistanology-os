import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import {
  appConfig, connect, createAuth, createSchedulingHold, databaseConfig, expireSchedulingHolds,
  localDirectory, newSchedulingSession, payDatabaseConfig, saveSchedulingPolicy,
} from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { publicPayment, requestPaymentRefund, listPayments, paymentDetails, paymentReviews } from '../packages/foundation/src/pay.js';
import { processPayJob } from '../packages/foundation/src/pay-worker.js';
import type { PayConnection } from '../packages/foundation/src/pay-worker.js';
import { SimulatedPixProvider } from '../packages/foundation/src/pay-simulator.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { createPublicFixture } from './public-fixture.js';
import { nextWeekday } from './clinic-fixture.js';

const config = appConfig(true);
const runtime = connect(config.DATABASE_URL);
const admin = connect(databaseConfig('migration', true));
const worker = connect(databaseConfig('worker', true));
const pay = connect(payDatabaseConfig(true));
const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
const api = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET });
const directory = new Map<string, SimulatedPixProvider>();
let owner: string, outsider: string, nextDate = 0;
let nextAddress = 10;

beforeAll(async () => {
  await runMigrations(admin.db);
  const { password } = await demoCredentials(localDirectory(), true);
  owner = await fixtureIdentity(admin.db, auth, { name: 'Financeiro sintético', email: randomUUID() + '@vista-demo.test' }, password);
  outsider = await fixtureIdentity(admin.db, auth, { name: 'Equipe externa sintética', email: randomUUID() + '@vista-demo.test' }, password);
});

afterEach(async () => {
  for (const id of directory.keys()) await admin.db.execute(sql`
    update pay_job set completed_at=clock_timestamp() where organization_id=(select organization_id from pay_connection where id=${id})`);
  directory.clear();
});

afterAll(async () => {
  await api.close();
  await Promise.all([admin.close(), runtime.close(), worker.close(), pay.close()]);
});

async function setup(enabled = true) {
  const fixture = await createPublicFixture(admin.db, owner, outsider);
  const day = nextWeekday(1, nextDate++);
  const { clinic } = fixture;
  const id = randomUUID();
  const secret = randomBytes(32).toString('hex');
  const provider = new SimulatedPixProvider('local-' + id);
  directory.set(id, provider);
  const digest = createHash('sha256').update(secret).digest('hex');
  await admin.db.execute(sql`insert into pay_connection(id,organization_id,provider,environment,account_ref,credential_ref,webhook_digest,enabled)
    values(${id},${clinic.id},'simulated','local',${provider.owner},'tests',${digest},${enabled})`);
  await saveSchedulingPolicy(runtime.db, owner, clinic.id, fixture.service.id, {
    automatic: true, requiresEvaluation: false, allowUnknownTotal: false, holdMinutes: 15, depositMode: 'fixed', depositValue: 5000,
  }, randomUUID());
  const session = await newSchedulingSession(runtime.db, 'web');
  const input = { day, professionalId: fixture.primary, serviceId: fixture.service.id, startsAt: day + 'T12:00:00Z',
    phone: '(00) 90000-0001', name: 'Pessoa Pix Sintética', email: null };
  const reserve = async (caller = session, startsAt = input.startsAt) => (await createSchedulingHold(runtime.db, clinic.slug, { ...input, startsAt },
    randomUUID(), { session: caller, channel: 'web', network: randomUUID() }, config.BETTER_AUTH_SECRET, randomUUID())).reservation;
  return { clinic, id, secret, provider, session, hold: await reserve(), reserve };
}
type Fixture = Awaited<ReturnType<typeof setup>>;
type Intent = { id: string; state: string; application: string; amountCents: number; pix: { copyPaste: string; expiresAt: string } | null };

function resolve(settings: PayConnection) {
  const provider = directory.get(settings.id);
  if (!provider) throw new Error('Configuração sintética não encontrada.');
  return provider;
}
const processOne = () => processPayJob(pay.db, resolve);
const request = (f: Fixture) => publicPayment(runtime.db, f.hold.manageToken, f.session, true, randomUUID()) as Promise<Intent>;
const view = (f: Fixture) => publicPayment(runtime.db, f.hold.manageToken, f.session, false, randomUUID()) as Promise<Intent>;
const webhook = (f: Fixture, charge: string, event = randomUUID(), type = 'PAYMENT_RECEIVED', secret = f.secret) => api.inject({
  method: 'POST', url: '/api/webhooks/asaas/' + f.id, headers: { 'asaas-access-token': secret },
  payload: { id: event, event: type, payment: { id: charge, value: 999, billingType: 'BOLETO', extraField: true }, ignored: true },
});
const refund = (f: Fixture, intent: string, amountCents: number, requestKey = randomUUID()) =>
  requestPaymentRefund(runtime.db, owner, f.clinic.id, intent, { amountCents, requestKey, reason: 'Motivo sintético' }, randomUUID()) as
    Promise<{ id: string; state: string; amountCents: number }>;

async function intentStatus(id: string) {
  const { rows: [row] } = await admin.db.execute<{state: string; application: string; provider_charge: string | null; attempts: number}>(sql`
    select state,application,provider_charge,attempts from pay_intent where id=${id}`);
  return row;
}

async function bookingStatus(id: string) {
  const { rows: [row] } = await admin.db.execute<{status: string; approvals: number}>(sql`select a.status,
    (select count(*)::int from appointment_history h where h.appointment_id=a.id and h.action='approved') as approvals
    from appointment a where a.id=${id}`);
  return row;
}

async function due(id: string) {
  await admin.db.execute(sql`update pay_job set available_at=clock_timestamp()-interval '1 second' where intent_id=${id} or refund_id=${id}`);
}

async function ledger(id: string) {
  return (await admin.db.execute<{kind: string; amount_cents: number; fee_cents: number | null}>(sql`
    select kind,amount_cents,fee_cents from pay_ledger where intent_id=${id} order by recorded_at,id`)).rows;
}

async function reviews(f: Fixture) {
  return (await admin.db.execute<{reason: string}>(sql`select reason from pay_review where connection_id=${f.id}`)).rows.map(row => row.reason);
}

async function issue(f: Fixture) {
  const intent = await request(f);
  expect(await processOne()).toBe('processed');
  await due(intent.id);
  expect(await processOne()).toBe('processed');
  const stored = await intentStatus(intent.id);
  if (!stored?.provider_charge) throw new Error('Cobrança esperada.');
  return { ...intent, charge: stored.provider_charge };
}

async function expire(id: string) {
  await admin.db.transaction(async tx => {
    await tx.execute(sql`alter table appointment disable trigger appointment_commercial_guard`);
    await tx.execute(sql`update appointment set hold_expires_at=clock_timestamp()-interval '1 second' where id=${id}`);
    await tx.execute(sql`alter table appointment enable trigger appointment_commercial_guard`);
  });
  await expireSchedulingHolds(worker.db);
}

it('emite uma cobrança Pix para duas solicitações concorrentes e verifica eventos de forma independente', async () => {
  const f = await setup();
  const make = () => api.inject({ method: 'POST', url: '/api/public/v1/payments/request', remoteAddress: '198.18.80.'+nextAddress++,
    headers: { origin: config.APP_ORIGIN, 'x-booking-session': f.session }, payload: { token: f.hold.manageToken } });
  const requestStarted = performance.now();
  const attempts = await Promise.all([make(), make()]);
  const requestMs = performance.now() - requestStarted;
  expect(attempts.map(a => a.statusCode)).toEqual([202,202]);
  expect(attempts[0]?.headers['cache-control']).toEqual('no-store');
  const one = attempts[0]!.json<Intent>();
  expect(attempts[1]!.json<Intent>().id).toEqual(one.id);
  const start = performance.now();
  const result = await Promise.all([processOne(),processOne()]);
  expect(result.sort()).toEqual(['idle','processed']);
  const issueMs = performance.now() - start;
  expect(f.provider.issueCalls).toBe(1);
  const charge = (await intentStatus(one.id))!.provider_charge!;
  await due(one.id);
  await processOne();
  const shown = await view(f);
  expect(shown).toMatchObject({ state:'payable', amountCents:5000, pix:{copyPaste:expect.stringMatching(/^SIMULADO/)} });
  expect(Date.parse(shown.pix!.expiresAt)).toBeGreaterThan(f.hold.holdExpiresAt.valueOf());
  expect((await webhook(f,charge,randomUUID(),'PAYMENT_RECEIVED','x'.repeat(40))).statusCode).toBe(401);
  f.provider.charges.set(charge,{ ...f.provider.charges.get(charge)!,status:'settling' });
  const fake = await webhook(f,charge);
  expect(fake.statusCode).toBe(200);
  await processOne();
  expect((await bookingStatus(f.hold.id))?.status).toBe('pending');
  f.provider.receive(charge);
  const event = randomUUID();
  const started = performance.now();
  const receipts = await Promise.all([webhook(f,charge,event),webhook(f,charge,event),webhook(f,charge)]);
  expect(receipts.every(hook => hook.statusCode === 200)).toBe(true);
  const inboxMs = performance.now() - started;
  const appliedAt = performance.now();
  await Promise.all([processOne(),processOne(),processOne()]);
  expect(await bookingStatus(f.hold.id)).toEqual({status:'confirmed',approvals:1});
  expect(await ledger(one.id)).toEqual([{kind:'receipt',amount_cents:5000,fee_cents:99}]);
  expect(await intentStatus(one.id)).toMatchObject({state:'received',application:'scheduled'});
  const counts = (await admin.db.execute<{inbox: number; ledger: number}>(sql`
    select (select count(*)::int from pay_inbox where connection_id=${f.id}) as inbox,
      (select count(*)::int from pay_ledger where intent_id=${one.id}) as ledger`)).rows[0];
  expect(counts).toEqual({inbox:3,ledger:1});
  console.info('Vista Pay local benchmark', { requestMs, issueMs, inboxMs, applyMs: performance.now() - appliedAt, concurrentWorkers:3, ...counts });
  const before = await listPayments(runtime.db,owner,f.clinic.id,{});
  expect(before).toMatchObject({intents:[{received_cents:5000,procedure_balance_cents:18789,net_cents:4901,fee_cents:99}]});
  expect(await paymentDetails(runtime.db,owner,f.clinic.id,one.id)).toMatchObject({ledger:[{kind:'receipt',amount_cents:5000}]});

  // An old event and stale PSP observation cannot replace the receipt or reopen a charge.
  f.provider.charges.set(charge,{ ...f.provider.charges.get(charge)!,status:'payable' });
  await webhook(f,charge,randomUUID(),'PAYMENT_CREATED');
  await processOne();
  expect(await intentStatus(one.id)).toMatchObject({ state:'received' });
});

it('recupera timeout após emissão sem repetir POST e mantém timeout sem cobrança em conciliação', async () => {
  const before = await setup();
  const one = await request(before);
  before.provider.failIssue='before';
  await processOne();
  await due(one.id);
  await processPayJob(pay.db,resolve);
  expect(before.provider.issueCalls).toBe(1);
  expect(await intentStatus(one.id)).toMatchObject({state:'submission_unknown',provider_charge:null,attempts:1});
  expect(await reviews(before)).toContain('lookup_empty');
  const after = await setup();
  const two = await request(after);
  after.provider.failIssue='after';
  await processOne();
  expect(await intentStatus(two.id)).toMatchObject({state:'submission_unknown',provider_charge:null});
  await due(two.id);
  const restarted = connect(payDatabaseConfig(true));
  try { await processPayJob(restarted.db,resolve); } finally { await restarted.close(); }
  await due(two.id);
  await processOne();
  expect(await intentStatus(two.id)).toMatchObject({state:'payable',provider_charge:expect.any(String),attempts:1});
  expect(after.provider.issueCalls).toBe(1);
});

it('recupera lease após erro local de persistência sem emitir novamente e sinaliza listagem duplicada', async () => {
  const f = await setup();
  const intent = await request(f);
  const first = f.provider.create.bind(f.provider);
  f.provider.create = async input => {
    const charge = await first(input);
    await admin.db.execute(sql`update pay_job set lease_until=clock_timestamp()-interval '1 second' where intent_id=${intent.id}`);
    return charge;
  };
  expect(await processOne()).toBe('lease_lost');
  expect(await intentStatus(intent.id)).toMatchObject({state:'issuing',provider_charge:null});
  await processOne();
  expect(await intentStatus(intent.id)).toMatchObject({provider_charge:expect.any(String),attempts:1});
  expect(f.provider.issueCalls).toBe(1);

  const second = await setup();
  const other = await request(second);
  second.provider.failIssue='after';
  await processOne();
  const only = [...second.provider.charges.values()][0]!;
  second.provider.charges.set('duplicate_charge',{ ...only,id:'duplicate_charge' });
  await due(other.id);
  await processOne();
  expect(await reviews(second)).toContain('duplicate_reference');
  expect(await intentStatus(other.id)).toMatchObject({state:'review',provider_charge:null});
});

it('revisa valor e conta divergentes, recebimento manual, cobrança desconhecida e vazamento entre clínicas', async () => {
  const value = await setup();
  const a = await issue(value);
  value.provider.receive(a.charge,{amountCents:4900});
  await webhook(value,a.charge);
  await processOne();
  expect(await bookingStatus(value.hold.id)).toMatchObject({status:'pending'});
  expect(await ledger(a.id)).toContainEqual(expect.objectContaining({amount_cents:4900}));
  expect(await reviews(value)).toContain('amount_mismatch');

  const account = await setup();
  const b = await issue(account);
  account.provider.owner='conta-alheia';
  account.provider.receive(b.charge);
  await webhook(account,b.charge);
  await processOne();
  expect(await reviews(account)).toContain('account_mismatch');
  expect(await ledger(b.id)).toHaveLength(0);

  const manual = await setup();
  const c = await issue(manual);
  manual.provider.receive(c.charge,{method:'RECEIVED_IN_CASH'});
  await webhook(manual,c.charge);
  await processOne();
  expect(await reviews(manual)).toContain('method_mismatch');
  expect(await ledger(c.id)).toHaveLength(0);
  await webhook(manual,b.charge);
  await processOne();
  expect(await reviews(manual)).toContain('unknown_charge');
  expect(await paymentReviews(runtime.db,owner,manual.clinic.id,{})).toEqual(expect.arrayContaining([expect.objectContaining({reason:'unknown_charge'})]));
  expect(await bookingStatus(account.hold.id)).toMatchObject({status:'pending'});
  await expect(listPayments(runtime.db,outsider,manual.clinic.id,{})).rejects.toThrow();
  await expect(requestPaymentRefund(runtime.db,owner,manual.clinic.id,a.id,{requestKey:randomUUID(),amountCents:1,reason:'Teste'},randomUUID())).rejects.toThrow();
});

it('expira reserva durante verificação externa, registra crédito tardio e preserva o novo ocupante', async () => {
  const f = await setup();
  const p = await issue(f);
  f.provider.receive(p.charge);
  await webhook(f,p.charge);
  let unblock!: () => void;
  let arrived!: () => void;
  const waiting = new Promise<void>(resolve => { arrived = resolve; });
  const blocked = new Promise<void>(resolve => { unblock = resolve; });
  f.provider.onRetrieve = async () => { arrived(); await blocked; };
  const running = processOne();
  try {
    await waiting;
    await expire(f.hold.id);
    const replacement = await f.reserve();
    expect((await bookingStatus(replacement.id))?.status).toEqual('pending');
    expect((await view(f)).pix).toBeNull();
  } finally {
    unblock();
    await running;
  }
  expect(await intentStatus(p.id)).toMatchObject({state:'review',application:'review'});
  expect(await bookingStatus(f.hold.id)).toEqual({status:'expired',approvals:0});
  expect(await ledger(p.id)).toHaveLength(1);
  expect(await reviews(f)).toContain('reservation_ineligible');
});

it('concilia corrida de cancelamento contra pagamento e preserva crédito após expiração', async () => {
  const f = await setup();
  const p = await issue(f);
  await expire(f.hold.id);
  f.provider.beforeCancel = (id) => f.provider.receive(id,{paidAt:new Date(f.hold.holdExpiresAt.valueOf()+1000).toISOString()});
  await due(p.id);
  await processOne();
  expect(f.provider.cancelCalls).toBe(1);
  expect(await reviews(f)).toContain('late_receipt');
  expect(await ledger(p.id)).toHaveLength(1);
  expect(await bookingStatus(f.hold.id)).toEqual({status:'expired',approvals:0});

  const other = await setup();
  const next = await issue(other);
  await expire(other.hold.id);
  await due(next.id);
  await processOne();
  expect(await intentStatus(next.id)).toMatchObject({state:'cancelled'});
  expect((await view(other)).pix).toBeNull();
});

it('estorna em partes e integralmente após verificação, com replay e limite pelo recebido', async () => {
  const f = await setup();
  const p = await issue(f);
  f.provider.receive(p.charge);
  await webhook(f,p.charge);
  await processOne();

  const key = randomUUID();
  const requests = await Promise.all([refund(f,p.id,1200,key),refund(f,p.id,1200,key)]);
  expect(requests[0]!.id).toBe(requests[1]!.id);
  await expect(refund(f,p.id,1201,key)).rejects.toMatchObject({cause:{constraint:'pay_refund_conflict'}});
  const first = requests[0]!;
  await processOne();
  expect(f.provider.refundCalls).toBe(1);
  expect(await ledger(p.id)).toHaveLength(1);
  const parts = f.provider.refundsByCharge.get(p.charge)!;
  f.provider.refundsByCharge.set(p.charge,parts.map(item => ({...item,status:'done'})));
  await due(first.id);
  await processOne();
  expect((await ledger(p.id)).filter(m => m.kind==='refund')).toEqual([{kind:'refund',amount_cents:1200,fee_cents:null}]);
  await expect(refund(f,p.id,3801)).rejects.toMatchObject({cause:{constraint:'pay_refund_conflict'}});

  const final = await refund(f,p.id,3800);
  f.provider.failRefund='after';
  await processOne();
  expect((await ledger(p.id)).filter(m => m.kind==='refund')).toHaveLength(1);
  const all = f.provider.refundsByCharge.get(p.charge)!;
  f.provider.refundsByCharge.set(p.charge,all.map(item => ({...item,status:'done'})));
  await due(final.id);
  await processOne();
  await webhook(f,p.charge,randomUUID(),'PAYMENT_REFUNDED');
  await processOne();
  expect((await ledger(p.id)).filter(m => m.kind==='refund')).toHaveLength(2);
  expect(await intentStatus(p.id)).toMatchObject({state:'refunded'});
  expect(f.provider.refundCalls).toBe(2);
  expect(await bookingStatus(f.hold.id)).toEqual({status:'confirmed',approvals:1});
});

it('protege confirmação, sessão e configuração padrão e trata saldo insuficiente de estorno', async () => {
  const inactive = await setup(false);
  await expect(request(inactive)).rejects.toThrow();
  expect(inactive.provider.issueCalls).toBe(0);
  const f = await setup();
  const p = await issue(f);
  const different = await newSchedulingSession(runtime.db,'web');
  await expect(publicPayment(runtime.db,f.hold.manageToken,different,false,randomUUID())).rejects.toThrow();
  const flags = (await admin.db.execute<{app:boolean; worker:boolean; payer:boolean; internal:boolean; can_update:boolean}>(sql`
    select has_function_privilege('vista_app','vista_private.pay_finish(uuid,uuid,jsonb)','execute') as app,
      has_function_privilege('vista_worker','vista_private.pay_finish(uuid,uuid,jsonb)','execute') as worker,
      has_function_privilege('vista_pay','vista_private.confirm_verified_scheduling_hold(uuid,uuid,uuid)','execute') as payer,
      has_function_privilege('vista_pay','vista_private.pay_finish_job(uuid,uuid,jsonb)','execute') as internal,
      has_table_privilege('vista_pay','public.appointment','update') as can_update`)).rows[0];
  expect(flags).toEqual({app:false,worker:false,payer:false,internal:false,can_update:false});
  f.provider.receive(p.charge);
  await due(p.id);
  await processOne(); // Recovers even with no webhook.
  expect(await bookingStatus(f.hold.id)).toEqual({status:'confirmed',approvals:1});
  await refund(f,p.id,5000);
  f.provider.failRefund='insufficient';
  await processOne();
  expect(await ledger(p.id)).toHaveLength(1);
  expect(await reviews(f)).toContain('rejected');
  await admin.db.execute(sql`update scheduling_session set revoked_at=clock_timestamp() where session_hash=
    (select hold_session_hash from appointment where id=${f.hold.id})`);
  await expect(view(f)).rejects.toThrow();
});

it('preserva o saldo do procedimento quando outra cobrança da mesma referência recebeu dinheiro', async () => {
  const f = await setup();
  const p = await issue(f);
  f.provider.receive(p.charge);
  await webhook(f,p.charge);
  await processOne();
  const duplicate = 'sim_alternativo';
  f.provider.charges.set(duplicate,{...f.provider.charges.get(p.charge)!,id:duplicate,receiptRef:'pix_alternativo'});
  await webhook(f,duplicate);
  await processOne();
  expect(await bookingStatus(f.hold.id)).toEqual({status:'confirmed',approvals:1});
  expect(await ledger(p.id)).toHaveLength(2);
  expect(await reviews(f)).toContain('duplicate_charge');
  expect(await listPayments(runtime.db,owner,f.clinic.id,{})).toMatchObject({
    intents:[{received_cents:10000,reconciliation_credit_cents:5000,procedure_balance_cents:18789}],
  });
});
it('registra crédito identificado enquanto a cobrança está sem vínculo definitivo', async () => {
  const f = await setup();
  const p = await request(f);
  f.provider.failIssue='after';
  await processOne();
  const candidate = [...f.provider.charges.keys()][0]!;
  f.provider.receive(candidate);
  await webhook(f,candidate);
  await processOne();
  expect(await ledger(p.id)).toEqual([{kind:'receipt',amount_cents:5000,fee_cents:99}]);
  expect(await reviews(f)).toEqual(expect.arrayContaining(['unbound_receipt','unbound_charge_event']));
  expect(await intentStatus(p.id)).toMatchObject({state:'review',application:'review',provider_charge:null});
  expect(await bookingStatus(f.hold.id)).toEqual({status:'pending',approvals:0});
  await due(p.id);
  await processOne();
  await due(p.id);
  await processOne();
  expect(await ledger(p.id)).toHaveLength(1);
  expect(await bookingStatus(f.hold.id)).toEqual({status:'pending',approvals:0});
});
