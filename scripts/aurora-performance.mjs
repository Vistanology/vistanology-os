import console from 'node:console';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, totalmem, version, release, platform } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { gzipSync } from 'node:zlib';
import pg from 'pg';
import { runMigrations } from '../packages/foundation/src/migration.ts';
import { createClinicFixture } from '../tests/clinic-fixture.ts';
import { appConfig, connect, createAuth, databaseConfig, localDirectory, processEvent } from '../dist/packages/foundation/src/index.js';
import { seedDemo } from '../dist/packages/foundation/src/seed.js';
import { createServer } from '../dist/apps/api/src/server.js';

const reference = [
  { name: 'Autônomo', category: 'autonomo', professionals: 1, patients: 500, historical: 3000 },
  { name: 'Clínica pequena', category: 'clinica_pequena', professionals: 5, patients: 3000, historical: 20000 },
  { name: 'Clínica média', category: 'clinica_media', professionals: 20, patients: 15000, historical: 100000 },
  { name: 'Clínica grande', category: 'clinica_grande', professionals: 50, patients: 50000, historical: 300000 },
];
const target = 'vista_bench_' + randomUUID().replaceAll('-', '');
const hostname = '127.0.0.1';
const port = 55432;
const origin = 'http://127.0.0.1:5312';
const settings = appConfig(false);
const password = randomUUID();
const at = day => new Date(day + 'T12:00:00Z');
const shift = (day, days) => new Date(at(day).getTime() + days * 86400000).toISOString().slice(0, 10);

function database(original) {
  const url = new URL(original);
  if (url.hostname !== hostname || Number(url.port) !== port) throw new Error('O benchmark requer o PostgreSQL local do projeto.');
  url.pathname = '/' + target;
  return connect(url.href);
}

async function provision() {
  const cluster = new pg.Client({ host: hostname, port, user: 'vista_cluster', database: 'postgres',
    password: (await readFile(join(localDirectory(), 'cluster-password'), 'utf8')).trim() });
  await cluster.connect();
  try {
    await cluster.query('CREATE DATABASE ' + target + ' OWNER vista_migrate');
    await cluster.query('REVOKE CONNECT, TEMPORARY ON DATABASE ' + target + ' FROM PUBLIC');
    await cluster.query('GRANT CONNECT ON DATABASE ' + target + ' TO vista_app, vista_worker');
  } finally { await cluster.end(); }
}

async function populate(admin, actor, volume, today) {
  const clinic = await createClinicFixture(admin.db, actor);
  const client = await admin.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("UPDATE organization SET category=$2, name=$3, created_at=$4 WHERE id=$1",
      [clinic.id, volume.category, 'Benchmark ' + volume.name, at(shift(today, -190))]);
    await client.query('INSERT INTO clinic_settings (organization_id,step,completed_at) VALUES ($1,7,now())', [clinic.id]);
    const { rows: [specialty] } = await client.query("INSERT INTO clinic_specialty (organization_id,name,key) VALUES ($1,'Clínica geral','benchmark') RETURNING id", [clinic.id]);
    const { rows: [service] } = await client.query("INSERT INTO clinic_service (organization_id,specialty_id,name,key,duration_minutes,price_cents) VALUES ($1,$2,'Consulta sintética','benchmark',30,15000) RETURNING id", [clinic.id, specialty.id]);
    await client.query('CREATE TEMP TABLE bench_pro (pos integer PRIMARY KEY, actor uuid, member uuid) ON COMMIT DROP');
    await client.query('INSERT INTO bench_pro SELECT n, gen_random_uuid(), gen_random_uuid() FROM generate_series(1,$1::integer) n', [volume.professionals]);
    await client.query("INSERT INTO auth_user (id,name,email,email_verified) SELECT actor,'Profissional ' || pos, actor || '@benchmark.test',true FROM bench_pro");
    await client.query('INSERT INTO membership (id,organization_id,user_id) SELECT member,$1,actor FROM bench_pro', [clinic.id]);
    await client.query('INSERT INTO clinic_professional (organization_id,membership_id) SELECT $1,member FROM bench_pro', [clinic.id]);
    await client.query('INSERT INTO professional_service (organization_id,professional_id,service_id) SELECT $1,member,$2 FROM bench_pro', [clinic.id, service.id]);
    await client.query("INSERT INTO clinic_professional_hours (organization_id,membership_id,weekday,opens_at,closes_at) SELECT $1,member,day,'08:00','17:00' FROM bench_pro CROSS JOIN generate_series(1,5) day", [clinic.id]);
    await client.query('CREATE TEMP TABLE bench_people (pos integer PRIMARY KEY, id uuid) ON COMMIT DROP');
    await client.query('INSERT INTO bench_people SELECT n, gen_random_uuid() FROM generate_series(1,$1::integer) n', [volume.patients]);
    await client.query("INSERT INTO patient (id,organization_id,name,creation_key) SELECT id,$1,'Paciente sintético ' || lpad(pos::text,5,'0'),gen_random_uuid() FROM bench_people", [clinic.id]);
    const todays = volume.professionals * 8;
    await client.query(`
      INSERT INTO appointment (organization_id,patient_id,professional_id,professional_user_id,service_id,service_label,starts_at,ends_at,creation_key)
      SELECT $1,p.id,u.member,u.actor,$2,'Consulta sintética',t.start,t.start + interval '30 minutes',gen_random_uuid()
      FROM generate_series(0,$3::integer + $4::integer - 1) n
      JOIN bench_pro u ON u.pos = 1 + n % $5::integer
      JOIN bench_people p ON p.pos = 1 + n % $6::integer
      CROSS JOIN LATERAL (SELECT (
        $7::date - CASE WHEN n < $4 THEN 0 ELSE 1 + (n-$4)/($5*16) END
        + time '08:00' + ((CASE WHEN n < $4 THEN n ELSE n-$4 END)/$5 % 16) * interval '30 minutes'
      ) AT TIME ZONE 'America/Sao_Paulo' AS start) t`,
      [clinic.id, service.id, volume.historical, todays, volume.professionals, volume.patients, today]);
    await client.query(`
      INSERT INTO financial_obligation (organization_id,appointment_id,payer,expected_cents,amount_cents,due_date,completed_at)
      SELECT organization_id,id,'direct',15000,15000,starts_at::date,ends_at
      FROM appointment WHERE organization_id=$1 AND starts_at < $2::date
      ORDER BY starts_at,id LIMIT $3`, [clinic.id, today, Math.floor(volume.historical / 10)]);
    await client.query(`
      INSERT INTO outbox_event (organization_id,type,resource_id,correlation_id)
      SELECT $1,'patient.created',id,gen_random_uuid() FROM bench_people WHERE pos<=100`, [clinic.id]);
    await client.query('COMMIT');
    return { ...volume, id: clinic.id, additionalAppointmentsToday: todays };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

function measureSummary(samples, wallMs, queries) {
  const latencies = samples.map(x => x.ms).sort((a, b) => a - b);
  const percentile = p => Number(latencies[Math.ceil(latencies.length * p) - 1].toFixed(2));
  const statuses = Object.fromEntries([...new Set(samples.map(x => x.status))].map(
    status => [status, samples.filter(x => x.status === status).length]));
  return { samples: samples.length, elapsedMs: Math.round(wallMs), p50Ms: percentile(.5), p95Ms: percentile(.95),
    throughputPerSecond: Number((1000 * samples.length / wallMs).toFixed(2)),
    errorCount: samples.filter(x => x.status < 200 || x.status >= 300).length, statuses, sqlCalls: queries };
}

async function main() {
  await provision();
  const admin = database(databaseConfig('migration', false));
  const runtime = database(settings.DATABASE_URL);
  const worker = database(databaseConfig('worker', false));
  const auth = createAuth(runtime.db, { origin, secret: settings.BETTER_AUTH_SECRET, mail: async () => {} });
  const app = createServer({ db: runtime.db, auth, origin, publicSecret: settings.BETTER_AUTH_SECRET });
  const starter = Date.now();
  let sqlCalls = 0;
  const originalQuery = pg.Client.prototype.query;
  try {
    await runMigrations(admin.db);
    const seed = await seedDemo(admin.db, auth, password);
    const { rows: [db] } = await admin.pool.query("SELECT current_setting('server_version') AS version, (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS today");
    const fixtures = [];
    for (const volume of reference) {
      const started = Date.now();
      const fixture = await populate(admin, seed.professional, volume, db.today);
      const previous = new Date(at(db.today));
      previous.setUTCDate(1);
      previous.setUTCMonth(previous.getUTCMonth() - 1);
      await admin.pool.query('SELECT vista_private.build_monthly_report($1,$2,null,$3)', [fixture.id, previous.toISOString().slice(0, 10), randomUUID()]);
      fixtures.push({ ...fixture, setupMs: Date.now() - started });
      console.log(volume.name + ' preparado em ' + (Date.now() - started) + ' ms.');
    }
    await admin.pool.query('ANALYZE');
    const { rows: [dbSize] } = await admin.pool.query('SELECT pg_database_size(current_database())::float8 AS bytes');
    const address = await app.listen({ host: hostname, port: 0 });
    pg.Client.prototype.query = function (...args) {
      sqlCalls++;
      return Reflect.apply(originalQuery, this, args);
    };
    let maximumWaiting = 0;
    const sample = async (path, init) => {
      const start = process.hrtime.bigint();
      try {
        const result = await globalThis.fetch(address + path, { ...init, signal: globalThis.AbortSignal.timeout(30_000) });
        await result.arrayBuffer();
        return { status: result.status, headers: result.headers, ms: Number(process.hrtime.bigint() - start) / 1e6 };
      } catch {
        return { status: 0, ms: Number(process.hrtime.bigint() - start) / 1e6 };
      }
    };
    const login = [];
    for (let i = 0; i < 3; i++) login.push(await sample('/api/auth/sign-in/email', {
      method: 'POST', body: JSON.stringify({ email: 'alex@vista-demo.test', password }),
      headers: { 'content-type': 'application/json', origin },
    }));
    const cookie = login[0]?.headers?.getSetCookie().map(value => value.split(';', 1)[0]).join('; ');
    if (!cookie) throw new Error('Conta sintética não autenticou no benchmark. Códigos: ' + login.map(x => x.status).join(', '));
    const cpuStart = process.cpuUsage();
    const memoryStartBytes = process.memoryUsage().rss;
    let peakRssBytes = memoryStartBytes;
    const operations = [];
    for (const fixture of fixtures) {
      const base = '/api/organizations/' + fixture.id;
      const day = shift(db.today, -1);
      const routes = [
        ['Hub', '/api/account/hub'], ['Estabelecimentos', '/api/organizations'], ['Troca de contexto', base],
        ['Dashboard', base + '/clinic'], ['Agenda diária', base + '/agenda?day=' + day],
        ['Agenda semanal', base + '/agenda?day=' + shift(day, -6) + '&through=' + day],
        ['Busca de pacientes', base + '/patients?search=0001'], ['Paginação de pacientes', base + '/patients?page=8'],
        ['Recepção', base + '/reception'], ['Financeiro', base + '/finance'],
        ['Lista de espera', base + '/waitlist'], ['Conversas', base + '/chat'], ['Avisos', base + '/notices'], ['Relatórios', base + '/reports'],
      ];
      for (const [name, route] of routes) {
        const request = () => sample(route, { headers: { cookie } });
        const countBeforeCold = sqlCalls;
        const cold = await request();
        const coldSql = sqlCalls - countBeforeCold;
        const start = process.hrtime.bigint();
        const countBeforeWarm = sqlCalls;
        const results = [];
        await Promise.all(Array.from({ length: 4 }, async () => {
          for (let i = 0; i < 8; i++) {
            results.push(await request());
            maximumWaiting = Math.max(maximumWaiting, runtime.pool.waitingCount);
            peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss);
          }
        }));
        operations.push({ scenario: fixture.name, operation: name, firstRequest: { ms: cold.ms, status: cold.status, sqlCalls: coldSql },
          warm: measureSummary(results, Number(process.hrtime.bigint() - start) / 1e6, sqlCalls - countBeforeWarm) });
      }
      console.log(fixture.name + ' medido.');
    }
    const workerStart = process.hrtime.bigint();
    const beforeWorker = sqlCalls;
    const deliveries = {};
    for (let index = 0; index <= 400; index++) {
      const outcome = await processEvent(worker.db);
      deliveries[outcome] = (deliveries[outcome] ?? 0) + 1;
      if (outcome === 'idle') break;
    }
    const workerMs = Number(process.hrtime.bigint() - workerStart) / 1e6;
    const buildFolder = 'apps/web/dist/assets';
    const bundle = await Promise.all((await readdir(buildFolder)).filter(file => /\.(js|css)$/.test(file)).map(async file => {
      const data = await readFile(join(buildFolder, file));
      return { file, bytes: data.length, gzipBytes: gzipSync(data).length };
    }));
    const output = {
      date: new Date().toISOString(), database: target, databaseBytes: dbSize.bytes, postgres: db.version,
      hardware: { platform: platform(), version: version(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, memoryBytes: totalmem() },
      node: process.version, concurrency: 4, samplesPerOperation: 32,
      login: login.map(value => ({ ms: value.ms, status: value.status })),
      scenarios: fixtures.map(({ name, category, professionals, patients, historical, additionalAppointmentsToday, setupMs }) =>
        ({ name, category, professionals, patients, historical, additionalAppointmentsToday, setupMs })),
      operations, cpuMicroseconds: process.cpuUsage(cpuStart), memoryStartBytes, peakRssBytes,
      pool: { limit: runtime.pool.options.max, connections: runtime.pool.totalCount, idle: runtime.pool.idleCount, observedWaitingHighWatermark: maximumWaiting },
      worker: { deliveries, elapsedMs: workerMs, sqlCalls: sqlCalls - beforeWorker, eventsPerSecond: (deliveries.delivered ?? 0) * 1000 / workerMs },
      durationMs: Date.now() - starter, bundle,
      limitations: ['HTTP loopback e API compilada, sem rede externa', 'Primeira requisição sem reiniciar caches do disco ou PostgreSQL',
        'SQL contabiliza chamadas do cliente, inclusive contexto e transações; não inclui instruções internas de funções SQL',
        'CPU e RSS correspondem ao processo Node do benchmark, não a todo o host ou ao PostgreSQL',
        'Agenda e pacientes têm carga representativa. Financeiro recebe 10% da carga histórica. Mensagens e lista de espera sem volume próprio',
        'Worker executado isoladamente após as medições HTTP. p99 omitido pelo tamanho da amostra'],
    };
    await mkdir('reports/v1.2-aurora-final/performance', { recursive: true });
    const fileName = process.argv.includes('--after') ? 'local-benchmark-after.json' : 'local-benchmark.json';
    await writeFile('reports/v1.2-aurora-final/performance/' + fileName, JSON.stringify(output, null, 2) + '\n');
    console.log('Medições gravadas. Erros HTTP: ' + operations.reduce((total, row) => total + row.warm.errorCount + Number(row.firstRequest.status !== 200), 0));
  } finally {
    pg.Client.prototype.query = originalQuery;
    await app.close();
    await Promise.all([admin.close(), runtime.close(), worker.close()]);
  }
}

main().catch(error => {
  console.error('Benchmark interrompido: ' + (error.cause?.message ?? error.message));
  process.exitCode = 1;
});
