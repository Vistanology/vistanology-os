import { randomBytes, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import {
  addScheduleBlock, appConfig, approveAppointment, bookAppointment, connect, createAuth, createSchedulingHold, databaseConfig,
  expireSchedulingHolds, localDirectory, newSchedulingSession, saveSchedulingPolicy,
} from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import * as schema from '../packages/foundation/src/schema.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { createPublicFixture } from './public-fixture.js';
import { nextWeekday } from './clinic-fixture.js';

const config = appConfig(true);
const runtime = connect(config.DATABASE_URL);
const admin = connect(databaseConfig('migration', true));
const worker = connect(databaseConfig('worker', true));
const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
const app = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET });
const policy = {
  automatic: true, requiresEvaluation: false, allowUnknownTotal: false, holdMinutes: 15,
  depositMode: 'fixed' as const, depositValue: 5000,
};
const v1 = '/api/public/v1';
type Fixture = Awaited<ReturnType<typeof createPublicFixture>>;
type Hold = { id: string; manageToken: string; holdExpiresAt: string; startsAt: string; endsAt: string; depositCents: number };
let owner: string;
let secondActor: string;
let address = 1;
let fixtureWeek = 0;

beforeAll(async () => {
  await runMigrations(admin.db);
  const { password } = await demoCredentials(localDirectory(), true);
  const [primary, secondary] = await Promise.all(['Responsável sintético', 'Profissional sintético'].map(name =>
    fixtureIdentity(admin.db, auth, { name, email: randomUUID() + '@vista-demo.test' }, password)));
  if (!primary || !secondary) throw new Error('Identidades sintéticas indisponíveis.');
  owner = primary;
  secondActor = secondary;
});

afterAll(async () => {
  await app.close();
  await Promise.all([runtime.close(), admin.close(), worker.close()]);
});

const legacy = (f: Fixture) => '/api/public/clinics/' + f.clinic.slug;
const holds = (f: Fixture) => v1 + '/clinics/' + f.clinic.slug + '/holds';

function call(url: string, payload?: object, headers: Record<string, string> = {}, ip = '198.18.63.' + address++) {
  return app.inject({ url, method: payload ? 'POST' : 'GET', headers: { origin: config.APP_ORIGIN, ...headers }, payload, remoteAddress: ip });
}

function input(f: Fixture, time = '12:00', serviceId = f.service.id) {
  return {
    professionalId: f.primary, serviceId, day: f.day, startsAt: f.day + 'T' + time + ':00.000Z',
    name: 'Contato sintético Aline', phone: '(00) 90000-1234', email: '',
  };
}

async function credentials(session?: string, key = randomUUID()) {
  return { 'x-booking-session': session ?? await newSchedulingSession(runtime.db, 'web'), 'idempotency-key': key };
}

async function setup() {
  const f = { ...await createPublicFixture(admin.db, owner, secondActor), day: nextWeekday(1, fixtureWeek++) };
  await saveSchedulingPolicy(runtime.db, owner, f.clinic.id, f.service.id, policy, randomUUID());
  return f;
}

async function create(f: Fixture, time?: string) {
  const result = await call(holds(f), input(f, time), await credentials());
  expect(result.statusCode, result.payload).toBe(201);
  return result.json<Hold>();
}

function scan(f: Fixture, time?: string) {
  const { day, professionalId, serviceId } = input(f, time);
  return call(legacy(f) + '/slots?' + new URLSearchParams({ day, professionalId, serviceId }));
}

async function history(id: string, action: 'approved' | 'cancelled' | 'expired' | 'requested') {
  return admin.db.select().from(schema.appointmentHistory)
    .where(and(eq(schema.appointmentHistory.appointmentId, id), eq(schema.appointmentHistory.action, action)));
}

async function forceDeadline(id: string, seconds: number) {
  // Dedicated vista_test fixture. Production records prohibit rewriting the deadline.
  await admin.db.transaction(async tx => {
    await tx.execute(sql`alter table appointment disable trigger appointment_commercial_guard`);
    await tx.execute(sql`update appointment set hold_expires_at = clock_timestamp() + make_interval(secs => ${seconds}) where id = ${id}`);
    await tx.execute(sql`alter table appointment enable trigger appointment_commercial_guard`);
  });
}

async function confirm(id: string, organization: string) {
  const result = await admin.db.execute<{ confirmed: boolean }>(sql`
    select vista_private.confirm_verified_scheduling_hold(${organization}, ${id}, ${randomUUID()}) as confirmed`);
  return result.rows[0]?.confirmed;
}

it('concorrência Web, replay, sessão separada, recuperação com servidor novo e revogação', async () => {
  const f = await setup();
  const payload = input(f);
  const issued = await call(v1 + '/sessions', {});
  expect(issued.statusCode).toBe(201);
  const keys = await Promise.all([credentials(issued.json<{ session: string }>().session), credentials()]);
  const attempts = await Promise.all(keys.map(key => call(holds(f), payload, key)));
  expect(attempts.map(response => response.statusCode).sort()).toEqual([201, 409]);
  const index = attempts.findIndex(response => response.statusCode === 201);
  const created = attempts[index]!.json<Hold>();
  expect(created).toMatchObject({ status: 'pending', reason: 'payment_hold', depositCents: 5000, currency: 'BRL', priceCents: 23789 });
  expect(attempts[index]!.headers['cache-control']).toBe('no-store');
  expect(attempts[index]!.payload).not.toMatch(/Paciente|90000|holdSessionHash|holdNetworkHash/);
  expect((await scan(f)).payload).not.toContain(created.startsAt);
  expect(await history(created.id, 'requested')).toHaveLength(1);
  const trace = [
    ...await admin.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.resourceId, created.id)),
    ...await admin.db.select().from(schema.outbox).where(eq(schema.outbox.resourceId, created.id)),
  ];
  expect(trace).toHaveLength(2);
  const serializedTrace = JSON.stringify(trace);
  expect(serializedTrace).not.toContain(created.manageToken);
  expect(serializedTrace).not.toContain(keys[index]!['x-booking-session']);
  expect(serializedTrace).not.toContain(payload.phone);
  expect(serializedTrace).not.toContain(payload.name);

  const same = await call(holds(f), payload, keys[index]);
  expect(same.statusCode, same.payload).toBe(200);
  expect(same.json()).toEqual(created);
  const changed = await call(holds(f), { ...payload, name: 'Outro contato sintético' }, keys[index]);
  expect(changed.json()).toMatchObject({ code: 'idempotency_conflict' });
  const otherSession = await call(holds(f), payload, await credentials(undefined, keys[index]!['idempotency-key']));
  expect(otherSession.statusCode).toBe(409);
  expect(otherSession.payload).not.toContain(created.manageToken);

  const restartedConnection = connect(config.DATABASE_URL);
  const restarted = createServer({ db: restartedConnection.db, auth, origin: config.APP_ORIGIN, publicSecret: randomUUID() });
  try {
    const recovered = await restarted.inject({ url: holds(f), method: 'POST', payload, headers: { origin: config.APP_ORIGIN, ...keys[index] } });
    expect(recovered.statusCode, recovered.payload).toBe(200);
    expect(recovered.json()).toEqual(created);
  } finally {
    await restarted.close();
    await restartedConnection.close();
  }

  const secondTenant = await setup();
  const separate = await call(holds(secondTenant), input(secondTenant, '12:30'), keys[index]);
  expect(separate.statusCode, separate.payload).toBe(201);
  expect(separate.json<Hold>().manageToken).not.toBe(created.manageToken);
  const stored = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, created.id));
  expect(stored[0]?.manageHash).not.toBe(created.manageToken);
  expect(stored[0]?.holdSessionHash).not.toBe(keys[index]!['x-booking-session']);

  expect((await call(v1 + '/reservations/view', { token: randomBytes(32).toString('base64url') })).statusCode).toBe(404);
  expect((await call('/api/public/reservations/view', { token: created.manageToken })).statusCode).toBe(404);
  await admin.db.update(schema.appointments).set({ manageExpiresAt: new Date(0) }).where(eq(schema.appointments.id, created.id));
  expect((await call(v1 + '/reservations/view', { token: created.manageToken })).statusCode).toBe(404);
  await admin.db.update(schema.appointments).set({ manageHash: null, manageExpiresAt: null }).where(eq(schema.appointments.id, created.id));
  expect((await call(holds(f), payload, keys[index])).statusCode).toBe(404);
  expect(await history(created.id, 'requested')).toHaveLength(1);
});

it('usa o comando Web e WhatsApp na mesma agenda e protege a recepção, outro tenant e o buffer', async () => {
  const f = await setup();
  await admin.db.update(schema.clinicSettings).set({ bufferMinutes: 5 }).where(eq(schema.clinicSettings.organizationId, f.clinic.id));
  const other = { ...await createPublicFixture(admin.db, owner, secondActor), day: f.day };
  const [patient] = await admin.db.insert(schema.patients).values({
    organizationId: other.clinic.id, name: 'Paciente sintético administrativo', creationKey: randomUUID(),
  }).returning();
  const payload = input(f);
  async function synthetic(value: ReturnType<typeof input>) {
    return createSchedulingHold(runtime.db, f.clinic.slug, value, randomUUID(), {
      channel: 'whatsapp', session: await newSchedulingSession(runtime.db, 'whatsapp'), network: '192.0.2.10',
    }, config.BETTER_AUTH_SECRET, randomUUID());
  }
  const race = await Promise.allSettled([call(holds(f), payload, await credentials()), synthetic(payload)]);
  expect(race.filter(item => item.status === 'fulfilled' && (!('statusCode' in item.value) || item.value.statusCode === 201))).toHaveLength(1);
  const [occupied] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId, f.clinic.id));
  expect(occupied).toMatchObject({ pendingReason: 'payment_hold', bufferMinutes: 5 });
  expect(['web','whatsapp']).toContain(occupied?.bookingOrigin);

  const otherSlots = await scan(other);
  expect(otherSlots.payload).not.toContain(payload.startsAt);
  expect(otherSlots.payload).not.toContain(other.day + 'T12:30:00.000Z');
  const next = input(f, '13:10');
  const administrative = { ...input(other, '14:00'), patientId: patient!.id, creationKey: randomUUID() };
  expect((await bookAppointment(runtime.db, owner, other.clinic.id, administrative, randomUUID())).status).toBe('confirmed');
  const overlap = { ...administrative, startsAt: payload.startsAt, creationKey: randomUUID() };
  await expect(bookAppointment(runtime.db, owner, other.clinic.id, overlap, randomUUID())).rejects.toThrow(/indisponível/);
  const sharedRace = await Promise.allSettled([
    synthetic(next),
    bookAppointment(runtime.db, owner, other.clinic.id, { ...administrative, startsAt: other.day + 'T13:00:00.000Z', creationKey: randomUUID() }, randomUUID()),
  ]);
  expect(sharedRace.filter(item => item.status === 'fulfilled')).toHaveLength(1);
});

it('nega bypass público, aprovação manual, permissão ausente e manipulação de preço', async () => {
  const f = await setup();
  const payload = input(f);
  expect((await call(legacy(f))).json()).toMatchObject({ services: expect.arrayContaining([expect.objectContaining({ bookingMode: 'payment_hold' })]) });
  const attempt = await call(legacy(f) + '/appointments', { ...payload, creationKey: randomUUID() });
  expect(attempt.statusCode, attempt.payload).toBe(409);
  expect(attempt.json()).toMatchObject({ code: 'deposit_required' });
  expect((await call(holds(f), { ...payload, depositCents: 1, origin: 'whatsapp' }, await credentials())).statusCode).toBe(400);
  const hold = await create(f);
  await expect(approveAppointment(runtime.db, owner, f.clinic.id, hold.id, {}, randomUUID())).rejects.toThrow(/pagamento verificado/);
  await expect(approveAppointment(runtime.db, secondActor, f.clinic.id, hold.id, {}, randomUUID())).rejects.toThrow();
  const [booking] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, hold.id));
  const adminInput = { ...input(f, '12:30'), patientId: booking!.patientId, creationKey: randomUUID() };
  await expect(bookAppointment(runtime.db, owner, f.clinic.id, adminInput, randomUUID())).rejects.toMatchObject({
    cause: { constraint: 'appointment_requires_deposit' },
  });
  const { rows } = await runtime.db.execute<{ allowed: boolean }>(sql`
    select has_function_privilege('vista_app','vista_private.confirm_verified_scheduling_hold(uuid,uuid,uuid)','EXECUTE')
      or has_function_privilege('vista_worker','vista_private.confirm_verified_scheduling_hold(uuid,uuid,uuid)','EXECUTE') as allowed
  `);
  expect(rows[0]?.allowed).toBe(false);
  expect(await history(hold.id, 'approved')).toHaveLength(0);
});

it('valida sinal fixo, percentual, arredondamento, preço ausente, zero, avaliação e mudança de política', async () => {
  const f = await setup();
  const save = (value: Parameters<typeof saveSchedulingPolicy>[4]) =>
    saveSchedulingPolicy(runtime.db, owner, f.clinic.id, f.service.id, value, randomUUID());
  const setPrice = (priceCents: number | null) => admin.db.update(schema.services).set({ priceCents }).where(eq(schema.services.id, f.service.id));

  await expect(save({ ...policy, depositValue: 30000 })).rejects.toMatchObject({ cause: { constraint: 'scheduling_policy_invalid' } });
  const fixed = await create(f);
  await setPrice(23791);
  await save({ ...policy, depositMode: 'percentage', depositValue: 5000 });
  expect((await create(f, '12:30')).depositCents).toBe(11896);
  expect((await call(v1 + '/reservations/view', { token: fixed.manageToken })).json()).toMatchObject({ priceCents: 23789, depositCents: 5000 });
  await expect(setPrice(null)).rejects.toMatchObject({ cause: { constraint: 'scheduling_policy_invalid' } });
  await save(null);
  await setPrice(null);
  await expect(save(policy)).rejects.toMatchObject({ cause: { constraint: 'scheduling_policy_invalid' } });
  await expect(save({ ...policy, depositMode: 'percentage' })).rejects.toMatchObject({ cause: { constraint: 'scheduling_policy_invalid' } });
  await save({ ...policy, allowUnknownTotal: true });
  expect(await create(f, '13:00')).toMatchObject({ depositCents: 5000, priceCents: null });
  await save({ ...policy, depositValue: 0 });
  const standard = await call(legacy(f) + '/appointments', { ...input(f, '13:30'), creationKey: randomUUID() });
  expect(standard.statusCode, standard.payload).toBe(200);
  expect(standard.json()).toMatchObject({ status: 'confirmed' });
  for (const state of [{ automatic: false, requiresEvaluation: false }, { automatic: true, requiresEvaluation: true }]) {
    await save({ ...policy, depositValue: 0, ...state });
    const response = await call(legacy(f) + '/appointments', { ...input(f, '14:00'), creationKey: randomUUID() });
    expect(response.json()).toMatchObject({ code: 'review_required' });
  }
});

it('expira sem worker, disputa a vaga liberada e rejeita confirmação após aguardar o lock', async () => {
  const f = await setup();
  const initial = await create(f);
  const boundary = await admin.db.execute<{ before: boolean; equal: boolean; after: boolean }>(sql`
    select vista_private.scheduling_hold_open('2030-01-01 10:00Z', '2030-01-01 09:59:59.999999Z') as before,
      vista_private.scheduling_hold_open('2030-01-01 10:00Z', '2030-01-01 10:00Z') as equal,
      vista_private.scheduling_hold_open('2030-01-01 10:00Z', '2030-01-01 10:00:00.000001Z') as after`);
  expect(boundary.rows[0]).toEqual({ before: true, equal: false, after: false });

  await forceDeadline(initial.id, 2);
  let pending!: Promise<boolean | undefined>;
  await admin.db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'agenda:' + f.clinic.id}, 0))`);
    pending = confirm(initial.id, f.clinic.id);
    await expect.poll(async () => {
      const { rows } = await tx.execute<{ waiting: boolean }>(sql`
        select exists (
          select from pg_locks held
          join pg_locks waiter using (locktype, database, classid, objid, objsubid)
          where held.pid = pg_backend_pid() and held.locktype = 'advisory' and held.granted and not waiter.granted
        ) as waiting
      `);
      return rows[0]?.waiting;
    }, { timeout: 1500 }).toBe(true);
    await tx.execute(sql`select pg_sleep_until(hold_expires_at + interval '0.01 second') from public.appointment where id = ${initial.id}`);
  });
  expect(await pending).toBe(false);
  expect((await call(v1 + '/reservations/view', { token: initial.manageToken })).json()).toMatchObject({ status: 'expired' });
  expect((await scan(f)).payload).toContain(initial.startsAt);
  const keys = await Promise.all([credentials(), credentials()]);
  const attempts = await Promise.all(keys.map(key => call(holds(f), input(f), key)));
  expect(attempts.map(response => response.statusCode).sort()).toEqual([201, 409]);
  expect(await history(initial.id, 'expired')).toHaveLength(1);
  const restartedWorkerItem = await create(f, '12:30');
  await forceDeadline(restartedWorkerItem.id, 0);
  const restartedWorker = connect(databaseConfig('worker', true));
  try {
    await Promise.all([expireSchedulingHolds(worker.db), expireSchedulingHolds(restartedWorker.db)]);
  } finally {
    await restartedWorker.close();
  }
  expect(await history(restartedWorkerItem.id, 'expired')).toHaveLength(1);
  expect(await history(initial.id, 'expired')).toHaveLength(1);
  expect(await history(initial.id, 'approved')).toHaveLength(0);

  const competing = await create(f, '13:00');
  await forceDeadline(competing.id, 0);
  const [tooLate] = await Promise.all([confirm(competing.id, f.clinic.id), expireSchedulingHolds(worker.db)]);
  expect(tooLate).toBe(false);
  expect(await history(competing.id, 'expired')).toHaveLength(1);
  expect(await history(competing.id, 'approved')).toHaveLength(0);
});

it('cancelamento e confirmação concorrem, reagendamento não renova e falha preserva horário', async () => {
  const f = await setup();
  const first = await create(f);
  const other = await create(f, '12:30');
  const move = (time: string) => call(v1 + '/reservations/reschedule', {
    token: first.manageToken, day: f.day, startsAt: input(f, time).startsAt,
  });
  expect((await move('12:30')).statusCode).toBe(409);
  expect((await call(v1 + '/reservations/view', { token: first.manageToken })).json()).toMatchObject({ startsAt: first.startsAt });
  const key = await credentials();
  const moving = await Promise.all([move('13:00'), call(holds(f), input(f, '13:00'), key)]);
  expect(moving.filter(result => result.statusCode < 300)).toHaveLength(1);
  expect((await call(v1 + '/reservations/view', { token: first.manageToken })).json()).toMatchObject({ holdExpiresAt: first.holdExpiresAt });
  const [cancelled, confirmed] = await Promise.all([
    call(v1 + '/reservations/cancel', { token: other.manageToken }), confirm(other.id, f.clinic.id),
  ]);
  expect(Number(cancelled.statusCode === 200) + Number(confirmed)).toBe(1);
  expect((await history(other.id, 'approved')).length + (await history(other.id, 'cancelled')).length).toBe(1);
  if (cancelled.statusCode === 200) {
    expect((await call(v1 + '/reservations/cancel', { token: other.manageToken })).statusCode).toBe(200);
    expect(await history(other.id, 'cancelled')).toHaveLength(1);
  }
});

it('serializa bloqueio de expediente e alteração de política e limita retenções independentes de chaves', async () => {
  const f = await setup();
  const key = await credentials();
  const [block, booking] = await Promise.allSettled([
    addScheduleBlock(runtime.db, owner, f.clinic.id, { day: f.day, reason: 'Bloqueio sintético', professionalId: f.primary }),
    call(holds(f), input(f), key),
  ]);
  const booked = booking.status === 'fulfilled' && booking.value.statusCode === 201;
  expect(Number(block.status === 'fulfilled') + Number(booked)).toBe(1);

  const other = await setup();
  await Promise.all([
    saveSchedulingPolicy(runtime.db, owner, other.clinic.id, other.service.id, { ...policy, depositValue: 5100 }, randomUUID()),
    create(other),
  ]);
  const [stored] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId, other.clinic.id));
  expect([[1, 5000], [2, 5100]]).toContainEqual([stored?.schedulingPolicyVersion, stored?.bookingDepositCents]);

  const quota = await setup();
  const session = await newSchedulingSession(runtime.db, 'web');
  for (const time of ['12:00','12:30','13:00']) {
    const response = await call(holds(quota), input(quota, time), await credentials(session));
    expect(response.statusCode, response.payload).toBe(201);
  }
  const exceeded = await call(holds(quota), input(quota, '13:30'), await credentials(session));
  expect(exceeded.statusCode, exceeded.payload).toBe(429);
  expect(exceeded.json()).toMatchObject({ code: 'hold_limit' });

  const sameNetwork = '198.18.64.100';
  const networkClinic = await setup();
  for (const time of ['12:00', '12:30', '13:00', '13:30', '14:00']) {
    const response = await call(holds(networkClinic), input(networkClinic, time), await credentials(), sameNetwork);
    expect(response.statusCode, response.payload).toBe(201);
  }
  const excessNetwork = await call(holds(networkClinic), input(networkClinic, '14:30'), await credentials(), sameNetwork);
  expect(excessNetwork.statusCode).toBe(429);
  expect(excessNetwork.json()).toMatchObject({ code: 'hold_limit' });
});

it('mede disponibilidade, criação concorrente e lote de expiração no PostgreSQL local', async () => {
  const f = await setup();
  const inputs = ['12:00','12:30','13:00','13:30','14:00','14:30'].flatMap(time => {
    const first = input(f, time);
    const secondDay = new Date(Date.parse(f.day) + 86_400_000).toISOString().slice(0, 10);
    return [first, { ...first, day: secondDay, startsAt: first.startsAt.replace(f.day, secondDay) }];
  });
  const availability: number[] = [];
  for (let sample = 0; sample < 12; sample++) {
    const start = performance.now();
    expect((await scan(f)).statusCode).toBe(200);
    availability.push(performance.now() - start);
  }
  const keys = await Promise.all(inputs.map(() => credentials()));
  const createStarted = performance.now();
  const results = await Promise.all(inputs.map((payload, index) => call(holds(f), payload, keys[index])));
  const createMs = performance.now() - createStarted;
  expect(results.map(result => result.statusCode)).toEqual(Array.from({ length: 12 }, () => 201));
  const ids = results.map(result => result.json<Hold>().id);
  const size = await admin.db.execute<{ appointments: number }>(sql`select count(*)::int as appointments from public.appointment`);
  await admin.db.transaction(async tx => {
    await tx.execute(sql`alter table appointment disable trigger appointment_commercial_guard`);
    await tx.update(schema.appointments).set({ holdExpiresAt: sql`clock_timestamp()` })
      .where(eq(schema.appointments.organizationId, f.clinic.id));
    await tx.execute(sql`alter table appointment enable trigger appointment_commercial_guard`);
  });
  const expireStarted = performance.now();
  const expired = await expireSchedulingHolds(worker.db);
  const expireMs = performance.now() - expireStarted;
  expect(expired).toBeGreaterThanOrEqual(ids.length);
  expect(await history(ids[0]!, 'expired')).toHaveLength(1);
  const times = availability.sort((a, b) => a - b);
  console.info('Baseline local Aline', {
    appointments: size.rows[0]?.appointments, requests: 12, availabilityMedianMs: (times[5]! + times[6]!) / 2,
    availabilityMaxMs: times[11], concurrentCreationTotalMs: createMs, expirationBatchMs: expireMs, expired,
  });
});

it('recupera o mesmo commit após falha na resposta HTTP', async () => {
  const f = await setup();
  const key = await credentials();
  const failing = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET });
  failing.addHook('onSend', async (_request, reply) => {
    if (reply.statusCode === 201) throw new Error('Falha sintética após o commit.');
  });
  try {
    const response = await failing.inject({
      url: holds(f), method: 'POST', headers: { origin: config.APP_ORIGIN, ...key }, payload: input(f),
    });
    expect(response.statusCode).toBe(500);
    expect(response.payload).not.toContain('Falha sintética');
  } finally {
    await failing.close();
  }
  const [saved] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId, f.clinic.id));
  expect(saved?.status).toBe('pending');
  const retry = await call(holds(f), input(f), key);
  expect(retry.statusCode, retry.payload).toBe(200);
  expect(retry.json<Hold>().id).toBe(saved?.id);
  expect(await history(retry.json<Hold>().id, 'requested')).toHaveLength(1);
});

it('autoriza apenas sessões emitidas, vigentes e vinculadas ao canal', async () => {
  const f = await setup();
  const forged = await call(holds(f), input(f), await credentials(randomBytes(32).toString('base64url')));
  expect(forged.statusCode).toBe(401);
  const otherChannelSession = await newSchedulingSession(runtime.db, 'whatsapp');
  const invalidChannel = await call(holds(f), input(f), await credentials(otherChannelSession));
  expect(invalidChannel.statusCode).toBe(401);
  const session = await credentials();
  const hold = await call(holds(f), input(f), session);
  expect(hold.statusCode, hold.payload).toBe(201);
  const body = hold.json<Hold>();
  const [appointment] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, body.id));
  await admin.db.update(schema.schedulingSessions).set({ revokedAt: new Date() })
    .where(eq(schema.schedulingSessions.sessionHash, appointment!.holdSessionHash!));
  expect((await call(holds(f), input(f), session)).statusCode).toBe(401);
  expect((await call(v1 + '/reservations/view', { token: body.manageToken })).statusCode).toBe(200);

  const expiring = await credentials();
  const open = await call(holds(f), input(f, '12:30'), expiring);
  expect(open.statusCode).toBe(201);
  const [second] = await admin.db.select().from(schema.appointments).where(eq(schema.appointments.id, open.json<Hold>().id));
  await admin.db.update(schema.schedulingSessions).set({ expiresAt: new Date(0) })
    .where(eq(schema.schedulingSessions.sessionHash, second!.holdSessionHash!));
  expect((await call(holds(f), input(f, '12:30'), expiring)).statusCode).toBe(401);
});
