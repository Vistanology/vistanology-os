import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { connect } from '../packages/foundation/src/database.js';
import { databaseConfig } from '../packages/foundation/src/config.js';

it('distingue eventos futuros, vencidos e falhos sem expor conteúdo nem permitir acesso clínico', async () => {
  const connection = connect(databaseConfig('migration', true));
  const client = await connection.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [operator] } = await client.query("select user_id as id from platform_grant limit 1");
    const { rows: [organization] } = await client.query("select id from organization limit 1");
    if (!operator || !organization) throw new Error('Execute o seed de testes.');
    await client.query("select set_config('vista.actor_id', $1, true)", [operator.id]);
    const read = async () => (await client.query('select vista_private.platform_queue_diagnostics() as value')).rows[0].value as {
      pending: number; scheduled: number; due: number; leased: number; failed: number; completed: number;
    };
    const before = await read();
    expect(before).not.toBeNull();
    for (const state of ['future', 'due', 'failed', 'complete']) {
      await client.query(`insert into outbox_event (id, organization_id, type, resource_id, correlation_id, available_at, failed_at, completed_at)
        values ($1,$2,'aurora.synthetic',$3,$4,case when $5 = 'future' then clock_timestamp() + interval '1 day' else clock_timestamp() - interval '1 hour' end,
          case when $5 = 'failed' then clock_timestamp() end,case when $5 = 'complete' then clock_timestamp() end)`,
      [randomUUID(), organization.id, randomUUID(), randomUUID(), state]);
    }
    const after = await read();
    expect(after.pending).toBe(before.pending + 2);
    expect(after.scheduled).toBe(before.scheduled + 1);
    expect(after.due).toBe(before.due + 1);
    expect(after.failed).toBe(before.failed + 1);
    expect(after.completed).toBe(before.completed + 1);
    const { rows: [account] } = await client.query('select id from auth_user where id <> $1 limit 1', [operator.id]);
    await client.query("select set_config('vista.actor_id', $1, true)", [account.id]);
    expect(await read()).toBeNull();
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await connection.close();
  }
});
