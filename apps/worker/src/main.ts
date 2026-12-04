import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { setTimeout } from 'node:timers/promises';
import { cleanupCommunication, cleanupPush, clearExpiredPatientImports, connect, databaseConfig, distributeWaitlist, expirePublicReservations, expireSchedulingHolds, expireSchedulingSessions, processEvent, processMonthlyReport, localDirectory, webPushWorkerConfig } from '../../../packages/foundation/src/index.js';

import { notifyReceptionBooking } from '../../../packages/foundation/src/reception-handoff.js';
import { processWhatsAppJob } from '../../../packages/foundation/src/whatsapp-channel.js';
import { cloudCredentials, CloudSendError, whatsAppCloud } from '../../../packages/foundation/src/whatsapp-cloud.js';
import { sendStaffPush } from './push.js';

const isTest = process.env.VISTA_TEST === '1';
const connection = connect(databaseConfig('worker', isTest));
const push = isTest || process.env.VISTA_SIMULATED_ONLY === '1' ? undefined : webPushWorkerConfig();
const metaEnabled = !isTest && process.env.VISTA_SIMULATED_ONLY !== '1' && process.env.VISTA_WHATSAPP_NETWORK === '1';
const meta = metaEnabled ? z.object({ dataSecret: z.string().min(32), providers: z.record(z.string(),cloudCredentials) })
  .parse(JSON.parse(await readFile(join(localDirectory(),'whatsapp-outbound.json'),'utf8')) as unknown) : undefined;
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
        for (let batch = 0; running && batch < 5; batch++) {
          if (await expireSchedulingHolds(connection.db) < 200) break;
        }
        await cleanupCommunication(connection.db);
        await cleanupPush(connection.db);
        for (let index = 0; index < 12; index++) {
          if (!await processMonthlyReport(connection.db)) break;
        }
        await expireSchedulingSessions(connection.db);
        nextCleanup = Date.now() + 60_000;
      }
      const distributed = await distributeWaitlist(connection.db);
      const result = await processEvent(connection.db);
      const sent = push ? await sendStaffPush(connection.db, push) : false;
      const bookingNotice = await notifyReceptionBooking(connection.db);
      const whatsapp = meta ? await processWhatsAppJob(connection.db, meta.dataSecret, job => {
        const settings = meta.providers[job.credentialRef];
        if (!settings) throw new CloudSendError('rejected');
        return whatsAppCloud(settings, job.phone, fetch);
      }, true) : 'idle';
      if (result === 'idle' && distributed === -1 && !sent && whatsapp === 'idle' && !bookingNotice) await setTimeout(750);
      if (result === 'failed') console.error('Um evento atingiu o estado de falha permanente.');
    } catch {
      console.error('Falha no processamento da fila. Nova tentativa em cinco segundos.');
      await setTimeout(5_000);
    }
  }
} finally {
  await connection.close();
}
