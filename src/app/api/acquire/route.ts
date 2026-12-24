import { z } from 'zod';
import { CampaignPricing, CampaignStage, CampaignStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { diagnose, writePositioning } from '@/lib/acquire/diagnose';
import { recommend, scoreChannels, searchQueries } from '@/lib/acquire/channels';
import { moderateText } from '@/lib/moderation';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 90;

const schema = z.object({
  product: z.string().trim().min(10).max(600),
  audience: z.string().trim().min(3).max(300),
  problem: z.string().trim().min(10).max(600),
  alternative: z.string().trim().min(3).max(600),
  pricing: z.nativeEnum(CampaignPricing),
  stage: z.nativeEnum(CampaignStage),
  userCount: z.number().int().min(0).max(10_000_000).default(0),
  idealUsers: z.string().trim().min(3).max(800),
  replaceId: z.string().uuid().optional(),
  archiveExisting: z.boolean().optional().default(false),
});

/**
 * Opens a campaign: intake in, diagnosis and channels out.
 *
 * Two model calls, and only two. Channel scoring, the search queries and the
 * funnel arithmetic are all deterministic - see lib/acquire/channels.ts for why
 * that is a better answer here than a model rather than merely a cheaper one.
 *
 * The plan itself is generated separately, on the campaign page, for the same
 * reason sprint plans are: it is batched work that does not fit in one request,
 * and holding this route open for it would mean an intake form that times out.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'acquire_start', 6, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  // All eight answers are free text and all eight reach a model.
  const moderation = await moderateText(
    [input.product, input.audience, input.problem, input.alternative, input.idealUsers].join('\n'),
    { surface: 'private' },
  );
  if (moderation.flagged && !moderation.selfHarm) {
    return fail(
      422,
      'moderation',
      'We cannot work with that description. Describe the product and the problem rather than the people involved.',
    );
  }

  // One live campaign at a time, for the same reason as sprints: two at once
  // is how somebody finishes neither.
  const running = await prisma.campaign.findFirst({
    where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
  });
  if (running && (!input.archiveExisting || input.replaceId !== running.id)) {
    return fail(409, 'campaign_running', 'You already have a campaign open.', {
      campaignId: running.id,
    });
  }

  /*
   * Diagnosis and positioning in parallel. They are independent - one names the
   * bottleneck, the other writes the pitch - and running them together halves
   * the time somebody sits looking at a spinner after answering eight
   * questions.
   */
  const [verdict, positioning] = await Promise.all([diagnose(input), writePositioning(input)]);

  const scores = scoreChannels(input);
  const { primary, backup } = recommend(scores);

  const campaignData = input;

  // Replace a campaign only once the new diagnosis is ready. Roll back both changes together.
  const campaign = await prisma.$transaction(
    async (tx) => {
      const open = {
        userId: user.id,
        status: { in: [CampaignStatus.ACTIVE, CampaignStatus.DRAFT] },
      };
      if (running) {
        const archived = await tx.campaign.updateMany({
          where: { ...open, id: running.id },
          data: { status: CampaignStatus.ABANDONED },
        });
        if (!archived.count) return null;
      } else if (await tx.campaign.findFirst({ where: open, select: { id: true } })) return null;
      return tx.campaign.create({
        data: {
          userId: user.id,
          product: campaignData.product,
          audience: campaignData.audience,
          problem: campaignData.problem,
          alternative: campaignData.alternative,
          pricing: campaignData.pricing,
          stage: campaignData.stage,
          userCount: campaignData.userCount,
          idealUsers: campaignData.idealUsers,
          diagnosis: verdict.diagnosis,
          biggestRisk: verdict.biggestRisk,
          firstGoal: verdict.firstGoal,
          positioning: (positioning ?? {}) as unknown as Prisma.InputJsonValue,
          primaryChannel: primary?.channel ?? null,
          backupChannel: backup?.channel ?? null,
          channelScores: scores as unknown as Prisma.InputJsonValue,
          status: CampaignStatus.DRAFT,
        },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
  if (!campaign)
    return fail(409, 'changed', 'Your campaign changed. Refresh before starting over.');

  await track('idea_committed', {
    userId: user.id,
    props: {
      kind: 'campaign',
      campaignId: campaign.id,
      stage: input.stage,
      primaryChannel: primary?.channel,
      diagnosisSource: verdict.source,
      positioning: Boolean(positioning),
    },
  });

  return ok({
    campaignId: campaign.id,
    diagnosis: verdict,
    channels: scores,
    primary,
    backup,
    queries:
      positioning?.searchQueries && positioning.searchQueries.length > 0
        ? positioning.searchQueries
        : searchQueries(input),
    positioning,
  });
});
