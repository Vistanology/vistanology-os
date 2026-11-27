import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { renamedEvent, setOrganization } from './access.js';
import { agendaEvents } from './agenda.js';
import { clinicEvents } from './clinic.js';
import type { Database, Transaction } from './database.js';
import { financialEvents } from './finance.js';
import { invitationAccepted, invitationIssued } from './invitations.js';
import { insuranceEvents } from './insurance.js';
import { patientEvents } from './patients.js';
import { patientImportEvent } from './patient-import.js';
import { scheduleEvents } from './schedules.js';
import { receptionEvents } from './reception.js';
import { waitlistEvent } from './waitlist.js';
import { outbox, processedEvents } from './schema.js';

const leaseSchema = z.object({ id: z.uuid(), organization_id: z.uuid(), lease_token: z.uuid() });
const events = new Set([
  renamedEvent, invitationIssued, invitationAccepted, ...clinicEvents, ...scheduleEvents, ...patientEvents, ...agendaEvents, ...insuranceEvents,
  patientImportEvent, waitlistEvent, ...receptionEvents, ...financialEvents,
]);
type Lease = z.infer<typeof leaseSchema>;

export async function claimEvent(db: Database): Promise<Lease | undefined> {
  const { rows } = await db.execute(sql`select * from vista_private.claim_outbox()`);
  return rows[0] ? leaseSchema.parse(rows[0]) : undefined;
}

async function withLease<T>(db: Database, lease: Lease, operation: (tx: Transaction) => Promise<T>) {
  return db.transaction(async (tx) => {
    await setOrganization(tx, lease.organization_id);
    await tx.execute(sql`select set_config('vista.event_id', ${lease.id}, true)`);
    return operation(tx);
  });
}

const liveLease = (lease: Lease) => and(
  eq(outbox.id, lease.id),
  eq(outbox.organizationId, lease.organization_id),
  eq(outbox.leaseToken, lease.lease_token),
  gt(outbox.leaseUntil, sql`clock_timestamp()`),
  isNull(outbox.completedAt),
  isNull(outbox.failedAt),
);

export async function processEvent(db: Database): Promise<'idle' | 'delivered' | 'retry' | 'failed' | 'lease-lost'> {
  const lease = await claimEvent(db);
  if (!lease) return 'idle';
  try {
    return await withLease(db, lease, async (tx) => {
      const [event] = await tx.select().from(outbox).where(liveLease(lease)).for('update');
      if (!event) return 'lease-lost';
      if (!events.has(event.type)) {
        await tx.update(outbox).set({
          failedAt: sql`clock_timestamp()`, lastFailure: 'unsupported_event', leaseToken: null, leaseUntil: null,
        }).where(eq(outbox.id, event.id));
        return 'failed';
      }

      if (event.type.startsWith('appointment.')) {
        await tx.execute(sql`select vista_private.simulate_appointment_message(${event.id}, ${lease.lease_token})`);
      }
      if (event.type === waitlistEvent) {
        await tx.execute(sql`select vista_private.simulate_waitlist_message(${event.id}, ${lease.lease_token})`);
      }
      await tx.insert(processedEvents).values({ organizationId: event.organizationId, eventId: event.id }).onConflictDoNothing();
      await tx.update(outbox).set({
        completedAt: sql`clock_timestamp()`, leaseToken: null, leaseUntil: null,
      }).where(eq(outbox.id, event.id));
      return 'delivered';
    });
  } catch {
    const result = await withLease(db, lease, (tx) => tx.update(outbox).set({
      availableAt: sql`clock_timestamp() + make_interval(secs => power(2, ${outbox.attempts}))`,
      lastFailure: 'processing_error',
      failedAt: sql`case when ${outbox.attempts} >= 5 then clock_timestamp() end`,
      leaseToken: null,
      leaseUntil: null,
    }).where(liveLease(lease)).returning({ failedAt: outbox.failedAt }));
    return result[0] ? (result[0].failedAt ? 'failed' : 'retry') : 'lease-lost';
  }
}
