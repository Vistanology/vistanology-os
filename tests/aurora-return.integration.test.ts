import { expect, it } from 'vitest';
import { connect } from '../packages/foundation/src/database.js';
import { databaseConfig } from '../packages/foundation/src/config.js';
import { recommendedDate } from '../apps/web/src/return-date.js';

it('prévia de retorno acompanha datas civis e fim de mês do PostgreSQL real', async () => {
  const connection = connect(databaseConfig('migration', true));
  try {
    for (const [today, months] of [['2027-01-31', 1], ['2027-11-30', 3], ['2023-11-30', 3], ['2026-11-29', 3]] as const) {
      const { rows: [entry] } = await connection.pool.query('select ($1::date + make_interval(months => $2))::date::text as day', [today, months]);
      expect(recommendedDate(today, 'months', months)).toBe(entry.day);
    }
    expect(recommendedDate('2026-12-29', 'weeks', 1)).toBe('2027-01-05');
    expect(recommendedDate('2026-11-29', 'days', 15)).toBe('2026-12-14');
    expect(recommendedDate('2026-11-29', 'none', 0)).toBeNull();
    expect(recommendedDate('2026-11-29', 'months', 0)).toBeNull();
  } finally { await connection.close(); }
});
