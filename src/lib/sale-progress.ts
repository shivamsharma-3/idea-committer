import { z } from 'zod';
const count = z.number().int().min(0).max(1000000);
const cents = z.number().int().min(0).max(2000000000);
export const progressSchema = z
  .object({
    sprintId: z.string().min(1).max(90),
    outreach: count,
    replies: count,
    offers: count,
    sales: count,
    currency: z.enum(['USD', 'CAD', 'EUR', 'GBP', 'INR', 'AUD']),
    receipts: cents,
    costs: cents,
  })
  .strict()
  .refine((p) => p.replies <= p.outreach, 'Replies cannot exceed people contacted.')
  .refine(
    (p) => !!p.sales === !!p.receipts,
    'Enter both paid sales and money collected, or leave both at zero.',
  );
export type Progress = z.infer<typeof progressSchema>;
export function recommendation(p: Progress) {
  if (p.sales > 0) {
    if (p.receipts <= p.costs)
      return 'Before taking more orders, check cost per delivery and test a higher price or smaller scope.';
    return 'Deliver what you promised. Ask one satisfied buyer for a referral and repeat the channel that worked.';
  }
  if (p.offers >= 5)
    return 'Ask three people what stopped them buying. Change one thing about the offer and test it again.';
  if (p.offers)
    return 'Follow up once with interested buyers. Record the main objection before changing the price.';
  if (p.replies) return 'Send one interested person a clear price, delivery date and next step.';
  if (p.outreach >= 5)
    return 'Try a different audience or opening question. Test it with five new people before building more.';
  if (p.outreach)
    return 'Ask what people do today and what it costs them. Wait for a clear problem before pitching.';
  return 'Talk to one potential buyer about the last time they faced the problem.';
}
