import webPush from 'web-push';
import { claimPush, finishPush, isPushProvider } from '../../../packages/foundation/src/index.js';
import type { Database } from '../../../packages/foundation/src/index.js';

type SenderOptions = { subject: string; publicKey: string; privateKey: string };

export async function sendStaffPush(db: Database, vapidDetails: SenderOptions) {
  const job = await claimPush(db);
  if (!job) return false;
  if (!isPushProvider(job.subscription.endpoint)) {
    await finishPush(db, job.id, job.lease, 'rejected');
    return true;
  }
  let result: 'sent' | 'gone' | 'retry' | 'rejected' = 'sent';
  try {
    // A message has no clinic, patient, appointment or conversation fields.
    await webPush.sendNotification(job.subscription, '', {
      TTL: 120, timeout: 5000, urgency: 'normal', topic: 'vista-saude-avisos', vapidDetails,
    });
  } catch (failure) {
    const status = failure instanceof Error && 'statusCode' in failure ? failure.statusCode : undefined;
    result = status === 404 || status === 410 ? 'gone'
      : status === 400 || status === 401 || status === 403 ? 'rejected' : 'retry';
  }
  await finishPush(db, job.id, job.lease, result);
  return true;
}
