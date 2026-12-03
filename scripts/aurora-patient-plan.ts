import { readFile, writeFile } from 'node:fs/promises';
import { appConfig, connect, databaseConfig } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';

const folder = 'reports/v1.2-aurora-final/performance';
const benchmark = JSON.parse(await readFile(folder + '/local-benchmark.json', 'utf8')) as { database: string };
const target = benchmark.database;
if (!/^vista_bench_[a-f0-9]{32}$/.test(target)) throw new Error('Use uma base exclusiva do benchmark.');
const config = (source: string) => {
  const url = new URL(source);
  if (url.hostname !== '127.0.0.1' || url.port !== '55432') throw new Error('Use o PostgreSQL local.');
  url.pathname = '/' + target;
  return url.href;
};
const admin = connect(config(databaseConfig('migration', false)));
const runtime = connect(config(appConfig(false).DATABASE_URL));

try {
  const history = await admin.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`);
  if (history.rows[0]?.count !== 55) throw new Error('O comparativo exige uma nova base no checkpoint f38c3ca, com 55 migrations.');
  const { rows: [fixture] } = await admin.pool.query<{ organization_id: string; user_id: string }>(`
    SELECT o.id AS organization_id, u.id AS user_id
    FROM organization o CROSS JOIN auth_user u
    WHERE o.name='Benchmark Clínica grande' AND u.email='alex@vista-demo.test'`);
  if (!fixture) throw new Error('Cenário de clínica grande ausente.');
  const measure = async () => {
    const client = await runtime.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('vista.actor_id', $1, true), set_config('vista.organization_id', $2, true)",
        [fixture.user_id, fixture.organization_id]);
      const statement = `SELECT id, name, phone, email, external_code, created_at, updated_at
        FROM patient WHERE organization_id=$1 AND (
          position(lower($2) in lower(name)) > 0 OR position($3 in external_code) > 0
          OR position(lower($2) in lower(email)) > 0 OR position($2 in regexp_replace(phone, '[^0-9]', '', 'g')) > 0)
        ORDER BY name,id LIMIT 51`;
      const params = [fixture.organization_id, '0001', '0001'];
      const times = [];
      for (let i = 0; i < 3; i++) {
        const { rows: [row] } = await client.query<{ 'QUERY PLAN': [{ 'Execution Time': number; Plan: object }] }>(
          'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + statement, params);
        const plan = row?.['QUERY PLAN'][0];
        if (!plan) throw new Error('Plano de busca ausente.');
        times.push({ ms: plan['Execution Time'], plan: plan.Plan });
      }
      const results = await client.query<{ id: string }>(statement, params);
      return { times, ids: results.rows.map(row => row.id) };
    } finally {
      try { await client.query('ROLLBACK'); }
      finally { client.release(); }
    }
  };
  const before = await measure();
  await runMigrations(admin.db);
  const after = await measure();
  if (before.ids.length === 0 || before.ids.join(',') !== after.ids.join(',')) {
    throw new Error('O resultado autorizado divergiu no comparativo.');
  }
  await writeFile(folder + '/patient-plan-comparison.json', JSON.stringify({
    database: target, role: 'vista_app', query: 'Busca textual e por dígitos em 50 mil pacientes',
    rowsMatched: after.ids.length, before: before.times, after: after.times,
  }, null, 2) + '\n');
  console.log('Busca de pacientes (ms). Antes:', before.times.map(result => result.ms), 'Depois:', after.times.map(result => result.ms));
} finally { await Promise.all([admin.close(), runtime.close()]); }
