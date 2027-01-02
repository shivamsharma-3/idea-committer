import {savedBrief} from '@/lib/acquire/brief';
import { z } from 'zod';
import { CampaignStatus, Prisma, ProofKind, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { campaignPlan, CAMPAIGN_DAYS } from '@/lib/acquire/plan';
import { recommend, scoreChannels, searchQueries } from '@/lib/acquire/channels';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * Writes the week, once.
 *
 * Split from the intake route deliberately. That one already runs two model
 * calls before it can answer, and somebody who has just filled in eight
 * questions should get the diagnosis as soon as it exists rather than waiting
 * on a plan they have not asked for yet. It also keeps the per-minute token
 * spend under the limit without any pacing logic: three calls fired together
 * would exceed 8,000 tokens a minute on their own.
 *
 * Idempotent. A second call on a campaign that already has tasks returns them
 * instead of generating a different week - a refresh must not silently replace
 * work somebody has already started proving.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'acquire_plan', 6, 3600);
  if (limited) return limited;

  const parsed = await parseBody(
    req,
    z.object({
      campaignId: z.string().uuid().optional(),
      pace: z.enum(['short', 'full']).default('full'),
    }),
  );
  if (!parsed.ok) return parsed.response;
  const { campaignId, pace } = parsed.data;
  const campaign = await prisma.campaign.findFirst({
    where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
    orderBy: { createdAt: 'desc' },
    include: { tasks: { orderBy: { dayNumber: 'asc' } } },
  });

  if (!campaign) {
    return fail(404, 'no_campaign', 'Answer the questions first and we will write the week.');
  }

  if (campaignId && campaignId !== campaign.id)
    return fail(409, 'changed', 'Your campaign changed. Reload your week.');
  if (campaign.tasks.length > 0) {
    return ok({ campaignId: campaign.id, days: campaign.tasks, degraded: [], reused: true });
  }

  const input = {
    business:savedBrief(campaign.positioning),
    product: campaign.product,
    audience: campaign.audience,
    problem: campaign.problem,
    alternative: campaign.alternative,
    pricing: campaign.pricing,
    stage: campaign.stage,
    userCount: campaign.userCount,
    idealUsers: campaign.idealUsers,
  };

  const { primary, backup } = recommend(scoreChannels(input));

  const { days, degraded } = await campaignPlan(
    input,
    {
      diagnosis: campaign.diagnosis ?? '',
      firstGoal: campaign.firstGoal ?? '',
    },
    primary,
    backup,
    searchQueries(input),
    pace,
  );

  /*
   * Day one opens; the rest stay locked.
   *
   * Same rule as a sprint, and for the same reason - the whole product is that
   * tomorrow does not exist until today is proved. A campaign that handed over
   * seven unlocked days would be a to-do list.
   */
  const start = startOfTomorrowOrToday();

  const [written] = await prisma.$transaction([
    prisma.campaignTask.createMany({
      skipDuplicates: true,
      data: days.map((day) => ({
        campaignId: campaign.id,
        dayNumber: day.dayNumber,
        week: day.week,
        title: day.title,
        description: day.description,
        deliverable: day.deliverable,
        whyThisTask: day.whyThisTask,
        channel: day.channel,
        proofKind: PROOF_KIND[day.proofType],
        checks: day.checks as unknown as Prisma.InputJsonValue,
        estimatedHours: day.estimatedHours,
        status: day.dayNumber === 1 ? TaskStatus.UNLOCKED : TaskStatus.LOCKED,
        dueAt: new Date(start.getTime() + (day.dayNumber - 1) * 86_400_000),
      })),
    }),
    prisma.campaign.update({
      where: {
        id: campaign.id,
        updatedAt: campaign.updatedAt,
        userId: user.id,
        status: { in: [CampaignStatus.ACTIVE, CampaignStatus.DRAFT] },
      },
      data: { status: CampaignStatus.ACTIVE },
    }),
  ]);

  const tasks = await prisma.campaignTask.findMany({
    where: { campaignId: campaign.id },
    orderBy: { dayNumber: 'asc' },
  });

  if (!written.count)
    return ok({ campaignId: campaign.id, days: tasks, degraded: [], reused: true });
  await track('sprint_started', {
    userId: user.id,
    props: {
      kind: 'campaign',
      pace,
      campaignId: campaign.id,
      days: CAMPAIGN_DAYS,
      degraded: degraded.length,
      primaryChannel: primary?.channel,
    },
  });

  return ok({ campaignId: campaign.id, days: tasks, degraded, reused: false });
});

/*
 * The generator's proof vocabulary, in the schema's terms.
 *
 * SCREENSHOT maps to HUMAN rather than to a weaker machine check on purpose: a
 * screenshot of a sent DM proves nothing a machine can read, and pretending
 * otherwise would put a check on the one day that genuinely needs a person.
 */
const PROOF_KIND = {
  URL: ProofKind.URL,
  TEXT: ProofKind.DOCUMENT,
  SCREENSHOT: ProofKind.HUMAN,
} as const;

/** Midnight tonight, so day one is due at the end of the day it was written. */
function startOfTomorrowOrToday(): Date {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return end;
}
