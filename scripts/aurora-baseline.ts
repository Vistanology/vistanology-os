import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { connect } from '../packages/foundation/src/database.js';
import { databaseConfig } from '../packages/foundation/src/config.js';

// Read only, aggregate metadata. Never exports event payloads or account data.
const connection = connect(databaseConfig('migration'));
try {
  const { rows } = await connection.pool.query(`
    select type,
      count(*)::int as total,
      count(*) filter(where completed_at is not null)::int as completed,
      count(*) filter(where failed_at is not null)::int as failed,
      count(*) filter(where completed_at is null and failed_at is null and available_at > clock_timestamp())::int as scheduled,
      count(*) filter(where completed_at is null and failed_at is null and available_at <= clock_timestamp())::int as due,
      min(available_at) filter(where completed_at is null and failed_at is null and available_at <= clock_timestamp()) as oldest_due
    from outbox_event group by type order by type
  `);
  const matrix = await readFile('docs/REQUIREMENTS_TRACEABILITY.md', 'utf8');
  const states: Record<string, number> = {};
  for (const line of matrix.split('\n').filter(line => line.startsWith('| MP-'))) {
    const status = line.split('|')[7]?.trim() ?? 'unknown';
    states[status] = (states[status] ?? 0) + 1;
  }
  await mkdir('reports/v1.2-aurora/baseline', { recursive: true });
  await writeFile('reports/v1.2-aurora/baseline/operational-audit.json',
    JSON.stringify({ capturedAt: new Date().toISOString(), database: 'vista_dev', events: rows, traceabilityStates: states }, null, 2));
  console.log(JSON.stringify({ events: rows, traceabilityStates: states }, null, 2));
} finally { await connection.close(); }
