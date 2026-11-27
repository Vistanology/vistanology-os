import { z } from 'zod';

const optionalText = (maximum: number) => z.string().trim().max(maximum).transform((value) => value || null);
const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const positionCount = z.number().int().min(0).max(100);
export const specialtyName = z.string().trim().min(2).max(100);
export const onboardingStep = z.discriminatedUnion('step', [
  z.strictObject({
    step: z.literal(1), email: z.union([z.literal(''), z.email().max(254)]),
    phone: optionalText(40), address: optionalText(240),
  }),
  z.strictObject({ step: z.literal(2), specialties: specialtyName.array().min(1).max(20) }),
  z.strictObject({ step: z.literal(3), ownerPractices: z.boolean() }),
  z.strictObject({
    step: z.literal(4), team: z.strictObject({
      reception: positionCount, professional: positionCount, manager: positionCount, assistant: positionCount,
    }),
  }),
  z.strictObject({ step: z.literal(5), careMode: z.enum(['particular', 'insurance', 'both']) }),
  z.strictObject({
    step: z.literal(6), approval: z.enum(['manual', 'automatic']), opensAt: clockTime, closesAt: clockTime,
    scheduleChanges: z.enum(['review', 'immediate', 'blocked']).default('review'),
  }).refine((input) => input.opensAt < input.closesAt),
]);

export const serviceInput = z.strictObject({
  name: z.string().trim().min(2).max(100),
  specialtyId: z.uuid(),
  durationMinutes: z.number().int().min(5).max(480),
  priceCents: z.number().int().min(0).max(10_000_000).nullable().optional(),
});

export const scheduleChangeInput = z.strictObject({
  weekday: z.number().int().min(1).max(7), opensAt: clockTime, closesAt: clockTime,
  reason: z.string().trim().min(2).max(400),
}).refine((input) => input.opensAt < input.closesAt);
