import { z } from 'zod';
export const goals = ['Visitors', 'Trial users', 'Paying customers', 'Client enquiries'] as const;
export const briefSchema = z.object({
  constraints: z.string().trim().max(500).optional(),
  offer: z.string().trim().max(180).optional(),
  buyer: z.string().trim().min(3).max(300),
  goal: z.enum(goals),
  publish: z.string().trim().min(3).max(300),
  venue: z.string().trim().min(3).max(300),
  channel: z.enum([
    'reddit',
    'linkedin',
    'x',
    'cold_email',
    'communities',
    'product_hunt',
    'seo',
    'youtube',
    'partners',
  ]),
});
export type BusinessBrief = z.infer<typeof briefSchema>;
export function savedBrief(value: unknown) {
  const parsed = briefSchema.safeParse((value as { business?: unknown } | null)?.business);
  return parsed.success ? parsed.data : undefined;
}
export function objective(b: BusinessBrief) {
  switch (b.goal) {
    case 'Visitors':
      return 'Publish a useful example with a tagged link. Measure unique visits and clicks on the next step by source.';
    case 'Trial users':
      return 'Invite people to complete one useful action. Compare sign-ups with completed trials.';
    case 'Paying customers':
      return 'Quote a paid pilot with a clear scope. Track offers, accepted quotes and payments separately.';
    case 'Client enquiries':
      return 'Offer a short consultation. Count qualified enquiries and booked calls separately.';
  }
}
export function businessContext(b?: BusinessBrief) {
  return b
    ? JSON.stringify({
        corrections: b.constraints,
        offer: b.offer,
        buyer: b.buyer,
        goal: b.goal,
        whereToPublish: b.publish,
        whereToPromote: b.venue,
        channel: b.channel,
        measure: objective(b),
      })
    : '';
}
