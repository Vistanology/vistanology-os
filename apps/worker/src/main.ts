import { setTimeout } from 'node:timers/promises';
import { cleanupCommunication, clearExpiredPatientImports, connect, databaseConfig, distributeWaitlist, expirePublicReservations, processEvent, processMonthlyReport } from '../../../packages/foundation/src/index.js';

const connection = connect(databaseConfig('worker', process.env.VISTA_TEST === '1'));
let running = true;
let nextCleanup = 0;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { running = false; });
}

console.log('Worker da Vistanology iniciado.');
try {
  while (running) {
    try {
      if (Date.now() >= nextCleanup) {
        await clearExpiredPatientImports(connection.db);
        await expirePublicReservations(connection.db);
        await cleanupCommunication(connection.db);
        for (let index = 0; index < 12; index++) {
          if (!await processMonthlyReport(connection.db)) break;
        }
        nextCleanup = Date.now() + 60_000;
      }
      const distributed = await distributeWaitlist(connection.db);
      const result = await processEvent(connection.db);
      if (result === 'idle' && distributed === -1) await setTimeout(750);
      if (result === 'failed') console.error('Um evento atingiu o estado de falha permanente.');
    } catch {
      console.error('Falha no processamento da fila. Nova tentativa em cinco segundos.');
      await setTimeout(5_000);
    }
  }
} finally {
  await connection.close();
}
