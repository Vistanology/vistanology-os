import { z } from 'zod';

const depositValue = z.number().int().nonnegative();

export const schedulingPolicy = z.strictObject({
  automatic: z.boolean(),
  requiresEvaluation: z.boolean(),
  allowUnknownTotal: z.boolean(),
  holdMinutes: z.number().int().min(5).max(60),
  depositMode: z.enum(['none', 'fixed', 'percentage']),
  depositValue: depositValue.max(10_000_000),
}).refine(({ depositMode, depositValue }) =>
  (depositMode !== 'none' || depositValue === 0) && (depositMode !== 'percentage' || depositValue <= 10_000));

export type SchedulingPolicy = z.infer<typeof schedulingPolicy>;
