import { setTimeout } from 'node:timers/promises';
import { cleanupCommunication, cleanupPush, clearExpiredPatientImports, connect, databaseConfig, distributeWaitlist, expirePublicReservations, expireSchedulingHolds, expireSchedulingSessions, processEvent, processMonthlyReport, webPushWorkerConfig } from '../../../packages/foundation/src/index.js';

import { notifyReceptionBooking } from '../../../packages/foundation/src/reception-handoff.js';
import { assertWhatsAppPilot, processWhatsAppJob } from '../../../packages/foundation/src/whatsapp-channel.js';
import { CloudSendError, whatsAppCloud } from '../../../packages/foundation/src/whatsapp-cloud.js';
import { loadEnabledMetaProfile,loadEnabledWapiProfile } from '../../../packages/foundation/src/omega-secrets.js';
import { wapiBinding,wapiTransport } from '../../../packages/foundation/src/wapi.js';
import { wapiWindow } from '../../../packages/foundation/src/wapi-window.js';
import { sendStaffPush } from './push.js';

const isTest = process.env.VISTA_TEST === '1';
const meta = await loadEnabledMetaProfile('VISTA_WHATSAPP_NETWORK');
const wapi = await loadEnabledWapiProfile('VISTA_WAPI_NETWORK');
const connection = connect(databaseConfig('worker', isTest));
const push = isTest || process.env.VISTA_SIMULATED_ONLY === '1' ? undefined : webPushWorkerConfig();
const pilot = meta?.pilotRecipient ? { ...meta,pilotRecipient:meta.pilotRecipient } : undefined;
if (pilot) {
  try { await assertWhatsAppPilot(connection.db,pilot); }
  catch (error) { await connection.close(); throw error; }
}
const wapiPilot = wapi ? { ...wapi,...wapiBinding(wapi) } : undefined;
const wapiControl = wapi ? wapiWindow(wapi.windowEnd) : undefined;
const wapiSend = wapi && wapiControl ? wapiTransport(wapi,fetch,Date.now,wapiControl.active,wapiControl.stop) : undefined;
if (wapiPilot) {
  try { await assertWhatsAppPilot(connection.db,wapiPilot); }
  catch (error) { await connection.close(); throw error; }
}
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
        if (job.credentialRef!==meta.credentialRef || job.phone!==meta.phone) throw new CloudSendError('rejected');
        return whatsAppCloud(meta, job.phone, fetch,pilot?.pilotRecipient);
      }, true,pilot) : 'idle';
      const experimental = wapiPilot && wapiSend && wapiControl?.active()
        ? await processWhatsAppJob(connection.db,wapiPilot.dataSecret,() => wapiSend,true,wapiPilot) : 'idle';
      if (result === 'idle' && distributed === -1 && !sent && whatsapp === 'idle' && experimental === 'idle' && !bookingNotice) await setTimeout(750);
      if (result === 'failed') console.error('Um evento atingiu o estado de falha permanente.');
    } catch {
      console.error('Falha no processamento da fila. Nova tentativa em cinco segundos.');
      await setTimeout(5_000);
    }
  }
} finally {
  await connection.close();
}
