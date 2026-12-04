import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import {
  appConfig, connect, createAuth, createSchedulingHold, databaseConfig, changeSchedulingHold, newSchedulingSession,
  localDirectory, payDatabaseConfig, saveSchedulingPolicy,
} from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { acceptCheckoutEvent, processCheckoutJob } from '../packages/foundation/src/pay-checkout.js';
import { infinitePay } from '../packages/foundation/src/pay-infinitepay.js';
import { confirmManualPix, commandExternalRefund } from '../packages/foundation/src/pay-manual.js';
import { paymentDetails, paymentIntegrationReadiness, publicPayment, requestPaymentRefund } from '../packages/foundation/src/pay.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { nextWeekday } from './clinic-fixture.js';
import { createPublicFixture } from './public-fixture.js';

const config = appConfig(true);
const runtime = connect(config.DATABASE_URL);
const admin = connect(databaseConfig('migration', true));
const worker = connect(payDatabaseConfig(true));
const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
const api = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET });
let owner: string, outsider: string;
const clean = new Set<string>();
const trace = randomUUID;
let nextDate = 0;
let phoneSuffix = Math.floor(Math.random()*8000)+1000;

beforeAll(async () => {
  await runMigrations(admin.db);
  const { password } = await demoCredentials(localDirectory(), true);
  [owner, outsider] = await Promise.all(['Titular', 'Auxiliar'].map(name => fixtureIdentity(admin.db, auth, {
    name: name + ' sintético', email: trace() + '@vista-demo.test',
  }, password))) as [string, string];
});

afterEach(async () => {
  for (const id of clean) {
    await admin.db.execute(sql`update pay_checkout set completed_at=clock_timestamp() where organization_id=${id} and completed_at is null`);
    await admin.db.execute(sql`update pay_checkout_inbox set completed_at=clock_timestamp() where organization_id=${id} and completed_at is null`);
  }
  clean.clear();
});
afterAll(async () => { await api.close(); await Promise.all([runtime.close(), admin.close(), worker.close()]); });

async function setup(provider: 'infinitepay' | 'manual_pix' = 'infinitepay', allowCard = false, environment: 'local' | 'production' = 'local') {
  const f = await createPublicFixture(admin.db, owner, outsider);
  const id = trace(), token = randomBytes(32).toString('hex'), account = 'demo-' + id;
  const digest = createHash('sha256').update(token).digest('hex');
  clean.add(f.clinic.id);
  await admin.db.execute(sql`insert into pay_connection(id,organization_id,provider,environment,account_ref,credential_ref,
    webhook_digest,enabled,allow_checkout_card) values(${id},${f.clinic.id},${provider},${environment},${account},'transport',${digest},true,${allowCard})`);
  await saveSchedulingPolicy(runtime.db, owner, f.clinic.id, f.service.id, {
    automatic: true, requiresEvaluation: false, allowUnknownTotal: false, depositMode: 'fixed', depositValue: 5000, holdMinutes: 15,
  }, trace());
  const day = nextWeekday(1,nextDate++);
  const session = await newSchedulingSession(runtime.db, 'web');
  const hold = (await createSchedulingHold(runtime.db, f.clinic.slug, {
    day, startsAt: day + 'T12:00:00Z', name: 'Pessoa checkout sintética', phone: '(00) 90000-' + phoneSuffix++,
    email: null, professionalId: f.primary, serviceId: f.service.id,
  }, trace(), { channel: 'web', session, network: trace() }, config.BETTER_AUTH_SECRET, trace())).reservation;
  const payment = (create = false) => publicPayment(runtime.db, hold.manageToken, session, create, trace());
  const intent = await payment(true);
  const order = 'vista-pay-' + intent.id;
  let issues = 0, checks = 0;
  let losesResponse = false;
  let merchantMatches = true;
  const wallet = new Map<string, { amount: number; paid_amount: number; installments: number; capture_method: string }>();
  const http: typeof fetch = async (url, init) => {
    const endpoint = new URL(String(url));
    expect(endpoint.origin).toBe('https://api.checkout.infinitepay.io');
    expect(init?.redirect).toBe('error');
    expect(new Headers(init?.headers).get('X-Api-Key')).toBe('inchk_LOCAL_ONLY');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    if (endpoint.pathname === '/links') {
      issues++;
      expect(body).toMatchObject({ handle: account, order_nsu: order,
        items: [{ price: 5000, quantity: 1 }], options: { valid_until: hold.holdExpiresAt.toISOString(), single_payment: true,
          payment_methods_enabled: ['credit_card', 'pix'] } });
      if (losesResponse) throw new Error('resposta simulada perdida');
      return Response.json({ url: 'https://checkout.infinitepay.com.br/local-' + intent.id });
    }
    expect(endpoint.pathname).toBe('/payment_check');
    checks++;
    if (body.handle !== account || !merchantMatches) return new Response(null, { status: 403 });
    const found = body.order_nsu === order && body.slug === 'invoice' && wallet.get(String(body.transaction_nsu));
    return Response.json(found ? { success: true, paid: true, ...found } : { success: false, paid: false });
  };
  const work = () => processCheckoutJob(worker.db, job => {
    expect(job.connection).toBe(id);
    return infinitePay({ account: job.account, apiKey: 'inchk_LOCAL_ONLY' }, http);
  }, environment === 'production');
  const event = (txn: string, invoice = 'invoice', orderId = order) =>
    ({ order_nsu: orderId, invoice_slug: invoice, transaction_nsu: txn });
  const ledger = () => admin.db.execute<{kind: string; amount_cents: number; net_cents: number | null}>(sql`
    select kind,amount_cents,net_cents from pay_ledger where intent_id=${intent.id} order by recorded_at`).then(r => r.rows);
  return { ...f, id, token, account, hold, intent, payment, order, wallet, work, event, ledger,
    counts: () => ({ issues, checks }), dropResponse: () => { losesResponse = true; }, wrongMerchant: () => { merchantMatches = false; } };
}

it('grava um checkout, verifica a combinação de identificadores e confirma uma vez no PostgreSQL', async () => {
  const f = await setup();
  expect((await Promise.all([f.work(), f.work()])).sort()).toEqual(['idle', 'processed']);
  expect(await f.payment()).toMatchObject({ state: 'payable', provider: 'infinitepay', checkout: { expiresAt: f.hold.holdExpiresAt }, pix: null });
  expect(await acceptCheckoutEvent(runtime.db, f.id, f.token, f.event('falso', 'outro'))).toBe(true);
  await f.work();
  expect(await f.ledger()).toHaveLength(0);
  expect(await acceptCheckoutEvent(runtime.db, f.id, f.token, f.event('real', 'invoice', 'outro-pedido'))).toBe(false);
  f.wallet.set('real', { amount: 5000, paid_amount: 5010, installments: 1, capture_method: 'pix' });
  const receive = () => api.inject({ method: 'POST', url: '/api/webhooks/infinitepay/' + f.id + '/' + f.token,
    payload: { ...f.event('real'), amount: 999999, paid_amount: 10, capture_method: 'credit_card' } });
  expect((await Promise.all([receive(), receive()])).map(r => r.statusCode)).toEqual([200, 200]);
  await Promise.all([f.work(), f.work()]);
  expect(await f.payment()).toMatchObject({ state: 'received', reservationState: 'confirmed', checkout: null });
  expect(await f.ledger()).toEqual([{ kind: 'receipt', amount_cents: 5000, net_cents: null }]);
  expect(f.counts()).toEqual({ issues: 1, checks: 2 });
});

it('preserva emissão ambígua sem POST repetido e concilia recebimento após cancelamento', async () => {
  const f = await setup();
  f.dropResponse();
  await f.work();
  expect(await f.payment()).toMatchObject({ state: 'submission_unknown', checkout: null });
  expect(await f.work()).toBe('idle');
  expect(f.counts().issues).toBe(1);
  await changeSchedulingHold(runtime.db, f.hold.manageToken, trace());
  f.wallet.set('tardio', { amount: 5000, paid_amount: 5000, installments: 1, capture_method: 'pix' });
  expect(await acceptCheckoutEvent(runtime.db, f.id, f.token, f.event('tardio'))).toBe(true);
  await f.work();
  expect(await f.payment()).toMatchObject({ state: 'review', application: 'review', reservationState: 'cancelled' });
  expect(await f.ledger()).toHaveLength(1);
});

it('mantém conta, pedido e modalidade divergentes fora da confirmação', async () => {
  const f = await setup();
  const other = await setup();
  await f.work();
  await other.work();
  expect(await acceptCheckoutEvent(runtime.db, other.id, other.token, f.event('transacao'))).toBe(false);
  expect(await acceptCheckoutEvent(runtime.db, f.id, other.token, f.event('transacao'))).toBe(false);
  f.wallet.set('cartao', { amount: 5000, paid_amount: 5300, installments: 2, capture_method: 'credit_card' });
  await acceptCheckoutEvent(runtime.db, f.id, f.token, f.event('cartao'));
  await f.work();
  expect(await f.payment()).toMatchObject({ state: 'review', reservationState: 'pending' });
  f.wrongMerchant();
  f.wallet.set('pix', { amount: 5000, paid_amount: 5000, installments: 1, capture_method: 'pix' });
  await acceptCheckoutEvent(runtime.db, f.id, f.token, f.event('pix'));
  await f.work();
  expect(await f.ledger()).toHaveLength(1);
  expect(await f.payment()).toMatchObject({ reservationState: 'pending' });
});

it('registra Pix manual pelo financeiro e mantém devolução informada sem baixa automática', async () => {
  const f = await setup('manual_pix');
  const { rows:[stamp] } = await admin.db.execute<{ paid_at:string }>(sql`
    select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as paid_at`);
  if (!stamp) throw new Error('Relógio do PostgreSQL indisponível.');
  const evidence = { reference: 'extrato-' + trace(), amountCents: 5000, paidAt: stamp.paid_at };
  await expect(confirmManualPix(runtime.db, outsider, f.clinic.id, f.intent.id, evidence, trace())).rejects.toThrow();
  await expect(confirmManualPix(runtime.db, owner, f.clinic.id, f.intent.id, evidence, trace())).resolves.toMatchObject({ application: 'scheduled' });
  await expect(confirmManualPix(runtime.db, owner, f.clinic.id, f.intent.id, evidence, trace())).resolves.toMatchObject({ application: 'scheduled' });
  const requestKey = trace(), charge = evidence.reference, input = { charge, requestKey };
  await expect(requestPaymentRefund(runtime.db, owner, f.clinic.id, f.intent.id, {
    requestKey, amountCents: 5000, reason: 'Devolução de teste',
  }, trace())).rejects.toThrow();
  const refund = (command: Parameters<typeof commandExternalRefund>[4]) =>
    commandExternalRefund(runtime.db, owner, f.clinic.id, f.intent.id, command, trace());
  await expect(refund({ ...input, action: 'request', amountCents: 5000, reason: 'Devolução de teste' })).resolves.toMatchObject({ state: 'requested' });
  await refund({ ...input, action: 'wait' });
  await refund({ ...input, action: 'report', externalRef: 'devolucao-001' });
  await expect(refund({ ...input, action: 'verify', externalRef: 'devolucao-001', amountCents: 5000 })).rejects.toThrow();
  expect(await f.ledger()).toHaveLength(1);
  await admin.db.execute(sql`insert into membership_role(organization_id,membership_id,role_id)
    select organization_id,${f.secondary},id from organization_role where organization_id=${f.clinic.id} and code='owner'`);
  const verify = (amountCents: number) => commandExternalRefund(runtime.db, outsider, f.clinic.id, f.intent.id, {
    ...input,action:'verify',externalRef:'devolucao-001',amountCents,
  }, trace());
  await expect(verify(4999)).rejects.toThrow();
  await expect(verify(5000)).resolves.toMatchObject({ state:'verified' });
  expect(await f.ledger()).toMatchObject([{kind:'receipt',amount_cents:5000},{kind:'refund',amount_cents:5000}]);
  expect(await paymentDetails(runtime.db, owner, f.clinic.id, f.intent.id)).toMatchObject({
    state:'refunded',externalRefunds:[{ state:'verified',amount_cents:5000 }],
  });
});

it('reserva um único despacho comercial para uma autorização exata e restringe a entrada de eventos', async () => {
  const f = await setup('infinitepay',false,'production');
  await expect(paymentIntegrationReadiness(runtime.db,owner,f.clinic.id)).resolves.toMatchObject({
    infinitepay:'verification_pending',whatsapp:'unconfigured',simulatedPayments:false,
  });
  await expect(paymentIntegrationReadiness(runtime.db,outsider,f.clinic.id)).rejects.toThrow();
  expect(await f.work()).toBe('idle');
  expect(await acceptCheckoutEvent(runtime.db,f.id,f.token,f.event('blocked'))).toBe(false);
  expect(f.counts()).toEqual({ issues:0,checks:0 });
  await admin.db.execute(sql`insert into pay_checkout_authorization(intent_id,organization_id,connection_id,
    account_ref,amount_cents,authorization_ref,authorized_by,expires_at) values(
    ${f.intent.id},${f.clinic.id},${f.id},${f.account},4999,${trace()},${owner},clock_timestamp()+interval '3 minutes')`);
  expect(await f.work()).toBe('idle');
  await admin.db.execute(sql`update pay_checkout_authorization set amount_cents=5000 where intent_id=${f.intent.id}`);
  await Promise.all([f.work(),f.work()]);
  expect(f.counts().issues).toBe(1);
  expect(await f.payment()).toMatchObject({state:'payable'});
  expect(await acceptCheckoutEvent(runtime.db,f.id,f.token,f.event('accepted'))).toBe(true);
});
