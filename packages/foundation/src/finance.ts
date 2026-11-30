import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database, Transaction } from './database.js';
import {
  auditEvents, claimStages, financialAdjustments, financialEntries, financialPolicies, obligations, outbox, paymentMethods,
} from './schema.js';

const cents = z.number().int().min(0).max(10_000_000);
const reason = z.string().trim().min(2).max(240);
export const paymentInput = z.strictObject({
  amountCents: cents.min(1), method: z.string().trim().min(1).max(80), effectiveDate: z.iso.date(), creationKey: z.uuid(),
});
export const refundInput = z.strictObject({
  amountCents: cents.min(1), receiptId: z.uuid(), reason, effectiveDate: z.iso.date(), creationKey: z.uuid(),
});
export const priceAdjustmentInput = z.strictObject({ amountCents: cents, reason });
export const claimInput = z.strictObject({ stage: z.enum(claimStages), reference: z.string().trim().max(100), reason });
export const methodInput = z.strictObject({ name: z.string().trim().min(2).max(80), active: z.boolean().default(true) });
export const financePolicyInput = z.strictObject({ prepaymentAllowed: z.boolean() });

export const financeSearch = z.strictObject({
  page: z.number().int().min(1).max(100000).default(1),
  patientId: z.uuid().optional(),
  search: z.string().trim().max(100).default(''),
  payer: z.enum(['all', 'direct', 'insurance']).default('all'),
  status: z.enum(['all', 'Pendente', 'Recebido parcialmente', 'Recebido', 'Gratuito', 'Valor a definir']).default('all'),
  dueFrom: z.iso.date().optional(), dueThrough: z.iso.date().optional(),
}).refine(input => !input.dueFrom || !input.dueThrough || input.dueFrom <= input.dueThrough);
const safeAmount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const pageResult = z.object({
  pageInfo: z.object({ page: z.number().int(), pageSize: z.literal(50), matched: safeAmount, hasNext: z.boolean() }),
  summary: z.object({ expectedCents: safeAmount, billedCents: safeAmount, grossReceivedCents: safeAmount, refundedCents: safeAmount,
    netReceivedCents: safeAmount, balanceCents: safeAmount, unknownAmountCount: safeAmount }),
  items: z.array(z.object({
    id: z.uuid(), organizationId: z.uuid(), appointmentId: z.uuid(), payer: z.enum(['direct', 'insurance']),
    expectedCents: safeAmount.nullable(), amountCents: safeAmount.nullable(), dueDate: z.iso.date().nullable(),
    claimStage: z.enum(claimStages).nullable(), claimRef: z.string().nullable(), createdAt: z.string(), completedAt: z.string().nullable(),
    receivedCents: safeAmount, balanceCents: safeAmount.nullable(),
  })),
  reservations: z.array(z.object({ id: z.uuid(), patient: z.string(), service: z.string(), obligation_id: z.uuid().nullable(), review_required: z.boolean() })),
});

const methods = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Transferência', 'Outra forma'] as const;
export const financialEvents = [
  'finance.received', 'finance.refunded', 'finance.price_adjusted', 'finance.claim_changed',
  'finance.prepayment_prepared', 'finance.method_changed', 'finance.policy_changed',
] as const;
type Event = typeof financialEvents[number];
type ClaimStage = typeof claimStages[number];

const allowedTransitions: Record<ClaimStage, ClaimStage[]> = {
  unbilled: ['sent', 'review', 'cancelled'], sent: ['awaiting', 'denied', 'review', 'cancelled'],
  awaiting: ['denied', 'review', 'cancelled'], denied: ['review', 'sent', 'cancelled'],
  review: ['sent', 'awaiting', 'unbilled', 'cancelled'], cancelled: ['review'],
};

function scope(organizationId: string, id: string) {
  return and(eq(obligations.organizationId, organizationId), eq(obligations.id, id));
}

async function obligationForMutation(tx: Transaction, organizationId: string, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'finance:' + organizationId + ':' + id}, 0))`);
  const [obligation] = await tx.select().from(obligations).where(scope(organizationId, id));
  if (!obligation) throw new AccessError('unavailable');
  return obligation;
}

async function net(tx: Transaction, organizationId: string, id: string) {
  const [row] = await tx.select({
    total: sql<number>`coalesce(sum(case when ${financialEntries.type} = 'receipt' then ${financialEntries.amountCents} else -${financialEntries.amountCents} end), 0)::integer`,
  }).from(financialEntries).where(and(eq(financialEntries.organizationId, organizationId), eq(financialEntries.obligationId, id)));
  return row?.total ?? 0;
}

async function civilToday(tx: Transaction, timeZone: string) {
  const { rows } = await tx.execute(sql`select (statement_timestamp() at time zone ${timeZone})::date::text as today`);
  return z.iso.date().parse(rows[0]?.today);
}

async function recordedOperation(tx: Transaction, organizationId: string, creationKey: string, obligationId: string) {
  const [row] = await tx.select({ id: financialEntries.id, obligationId: financialEntries.obligationId }).from(financialEntries)
    .where(and(eq(financialEntries.organizationId, organizationId), eq(financialEntries.creationKey, creationKey)));
  if (row && row.obligationId !== obligationId) throw new ClinicConflict('Use uma nova referência para este lançamento.');
  return row;
}

async function log(tx: Transaction, organizationId: string, actorId: string, resourceId: string, correlationId: string, event: Event) {
  await tx.insert(auditEvents).values({ organizationId, actorId, action: event, resourceId, correlationId });
  await tx.insert(outbox).values({ organizationId, type: event, resourceId, correlationId });
}

export function financialDashboard(db: Database, actorId: string, organizationId: string, filters: z.infer<typeof financeSearch> = financeSearch.parse({})) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeRead, async (tx, org, grants) => {
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`select vista_private.financial_dashboard_page(${organizationId}, ${JSON.stringify(financeSearch.parse(filters))}) as value`);
    if (!entry?.value) throw new AccessError('missing-permission');
    const result = pageResult.parse(entry.value);
    const custom = await tx.select({ name: paymentMethods.name, active: paymentMethods.active }).from(paymentMethods)
      .where(eq(paymentMethods.organizationId, organizationId)).orderBy(paymentMethods.name);
    const [policy] = await tx.select().from(financialPolicies).where(eq(financialPolicies.organizationId, organizationId));
    return {
      ...result,
      methods: [...methods, ...custom.filter((item) => item.active).map((item) => item.name)], custom,
      prepaymentAllowed: policy?.prepaymentAllowed ?? true, today: await civilToday(tx, org.timeZone), timeZone: org.timeZone,
      canReceive: grants.has(organizationPermissions.financeReceive), canAdjust: grants.has(organizationPermissions.financeAdjust),
    };
  });
}

export function financialHistory(db: Database, actorId: string, organizationId: string, obligationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeRead, async (tx) => {
    const [row] = await tx.select({ id: obligations.id }).from(obligations).where(scope(organizationId, obligationId));
    if (!row) throw new AccessError('unavailable');
    const entries = await tx.select().from(financialEntries).where(and(eq(financialEntries.organizationId, organizationId),
      eq(financialEntries.obligationId, obligationId))).orderBy(desc(financialEntries.recordedAt)).limit(100);
    const adjustments = await tx.select().from(financialAdjustments).where(and(eq(financialAdjustments.organizationId, organizationId),
      eq(financialAdjustments.obligationId, obligationId))).orderBy(desc(financialAdjustments.recordedAt)).limit(100);
    return { entries, adjustments };
  });
}

export function preparePrepayment(db: Database, actorId: string, organizationId: string, appointmentId: string, correlationId: string) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeReceive, async (tx) => {
    const { rows } = await tx.execute(sql`select vista_private.prepare_prepayment(${organizationId}, ${appointmentId}) as id`);
    const id = z.uuid().safeParse(rows[0]?.id);
    if (!id.success) throw new ClinicConflict('O agendamento não aceita recebimento antecipado.');
    await log(tx, organizationId, actorId, id.data, correlationId, 'finance.prepayment_prepared');
    return { id: id.data };
  });
}

export function recordPayment(
  db: Database, actorId: string, organizationId: string, obligationId: string, input: z.infer<typeof paymentInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeReceive, async (tx, org) => {
    const obligation = await obligationForMutation(tx, organizationId, obligationId);
    const retry = await recordedOperation(tx, organizationId, input.creationKey, obligationId);
    if (retry) return { id: retry.id };
    if (input.effectiveDate > await civilToday(tx, org.timeZone)) throw new ClinicConflict('A data do recebimento não pode estar no futuro.');
    const [method] = await tx.select({ active: paymentMethods.active }).from(paymentMethods).where(and(
      eq(paymentMethods.organizationId, organizationId), eq(paymentMethods.name, input.method),
    ));
    if (!methods.some((name) => name === input.method) && !method?.active) throw new ClinicConflict('Selecione uma forma de pagamento ativa.');
    if (obligation.claimStage === 'cancelled' || obligation.amountCents === null
      || input.amountCents > obligation.amountCents - await net(tx, organizationId, obligationId)) {
      throw new ClinicConflict('Confira o valor pendente antes de registrar o recebimento.');
    }
    const [entry] = await tx.insert(financialEntries).values({ organizationId, obligationId, actorId, type: 'receipt', ...input })
      .returning({ id: financialEntries.id });
    if (!entry) throw new Error('O recebimento não foi gravado.');
    await log(tx, organizationId, actorId, entry.id, correlationId, 'finance.received');
    return entry;
  });
}

export function recordRefund(
  db: Database, actorId: string, organizationId: string, obligationId: string, input: z.infer<typeof refundInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeAdjust, async (tx, org) => {
    await obligationForMutation(tx, organizationId, obligationId);
    const retry = await recordedOperation(tx, organizationId, input.creationKey, obligationId);
    if (retry) return { id: retry.id };
    const [receipt] = await tx.select().from(financialEntries).where(and(eq(financialEntries.organizationId, organizationId),
      eq(financialEntries.obligationId, obligationId), eq(financialEntries.id, input.receiptId), eq(financialEntries.type, 'receipt')));
    if (!receipt) throw new AccessError('unavailable');
    const [refunds] = await tx.select({ total: sql<number>`coalesce(sum(${financialEntries.amountCents}), 0)::integer` })
      .from(financialEntries).where(and(eq(financialEntries.organizationId, organizationId), eq(financialEntries.obligationId, obligationId),
        eq(financialEntries.receiptId, receipt.id), eq(financialEntries.type, 'refund')));
    if (input.effectiveDate < receipt.effectiveDate || input.effectiveDate > await civilToday(tx, org.timeZone)
      || input.amountCents > receipt.amountCents - (refunds?.total ?? 0)) throw new ClinicConflict('Confira o valor disponível e a data do estorno.');

    const [entry] = await tx.insert(financialEntries).values({
      organizationId, obligationId, actorId, type: 'refund', method: receipt.method, ...input,
    }).returning({ id: financialEntries.id });
    if (!entry) throw new Error('O estorno não foi gravado.');
    await log(tx, organizationId, actorId, entry.id, correlationId, 'finance.refunded');
    return entry;
  });
}

export function adjustPrice(
  db: Database, actorId: string, organizationId: string, obligationId: string,
  input: z.infer<typeof priceAdjustmentInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeAdjust, async (tx) => {
    const item = await obligationForMutation(tx, organizationId, obligationId);
    if (item.amountCents === input.amountCents) return { adjusted: true };
    if (input.amountCents < await net(tx, organizationId, obligationId)) {
      throw new ClinicConflict('O valor cobrado não pode ser inferior ao total já recebido.');
    }
    await tx.update(obligations).set({ amountCents: input.amountCents }).where(scope(organizationId, obligationId));
    await tx.insert(financialAdjustments).values({
      organizationId, obligationId, actorId, previousAmountCents: item.amountCents, amountCents: input.amountCents, reason: input.reason,
    });
    await log(tx, organizationId, actorId, obligationId, correlationId, 'finance.price_adjusted');
    return { adjusted: true };
  });
}

export function changeClaim(
  db: Database, actorId: string, organizationId: string, obligationId: string, input: z.infer<typeof claimInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeAdjust, async (tx) => {
    const item = await obligationForMutation(tx, organizationId, obligationId);
    if (item.payer !== 'insurance' || !item.claimStage) throw new ClinicConflict('Este atendimento não possui faturamento de convênio.');
    if (item.claimStage === input.stage && item.claimRef === input.reference) return { changed: true };
    if (item.claimStage !== input.stage && !allowedTransitions[item.claimStage].includes(input.stage)) {
      throw new ClinicConflict('A etapa escolhida não é permitida neste estado.');
    }
    if (input.stage === 'cancelled' && await net(tx, organizationId, obligationId) > 0) {
      throw new ClinicConflict('Estorne os recebimentos antes de cancelar o faturamento.');
    }
    await tx.update(obligations).set({ claimStage: input.stage, claimRef: input.reference }).where(scope(organizationId, obligationId));
    await tx.insert(financialAdjustments).values({
      organizationId, obligationId, actorId, previousStage: item.claimStage, stage: input.stage, reference: input.reference, reason: input.reason,
    });
    await log(tx, organizationId, actorId, obligationId, correlationId, 'finance.claim_changed');
    return { changed: true };
  });
}

export function savePaymentMethod(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof methodInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeAdjust, async (tx) => {
    const key = input.name.normalize('NFC').toLocaleLowerCase('pt-BR');
    if (methods.some((method) => method.toLocaleLowerCase('pt-BR') === key)) throw new ClinicConflict('Essa forma de pagamento já está disponível.');
    await tx.insert(paymentMethods).values({ organizationId, ...input, key }).onConflictDoUpdate({
      target: [paymentMethods.organizationId, paymentMethods.key], set: { active: input.active },
    });
    await log(tx, organizationId, actorId, organizationId, correlationId, 'finance.method_changed');
    return { saved: true };
  });
}

export function saveFinancialPolicy(
  db: Database, actorId: string, organizationId: string, input: z.infer<typeof financePolicyInput>, correlationId: string,
) {
  return withOrganization(db, actorId, organizationId, organizationPermissions.financeAdjust, async (tx) => {
    await tx.insert(financialPolicies).values({ organizationId, ...input }).onConflictDoUpdate({
      target: financialPolicies.organizationId, set: input,
    });
    await log(tx, organizationId, actorId, organizationId, correlationId, 'finance.policy_changed');
    return input;
  });
}
