import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { invalidStage } from '@/lib/acquire/funnel';

const count = z.number().int().min(0).max(10000000);
const schema = z.object({
  campaignId: z.string().uuid(),
  found: count,
  contacted: count,
  replied: count,
  conversations: count,
  trials: count,
  active: count,
  paying: count,
});

export const PATCH = handler(async (req) => {
  const user = await requireUser();
  const limited = await enforceRateLimit(req, 'campaign_funnel', 120, 3600);
  if (limited) return limited;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { campaignId, ...counts } = parsed.data;
  const problem = invalidStage(counts);
  if (problem) return fail(422, 'counts', problem.message);
  const result = await prisma.campaign.updateMany({
    where: { id: campaignId, userId: user.id, status: { in: ['ACTIVE', 'DRAFT'] } },
    data: counts,
  });
  if (!result.count) return fail(404, 'missing', 'This campaign is no longer open.');
  return ok({ counts });
});
