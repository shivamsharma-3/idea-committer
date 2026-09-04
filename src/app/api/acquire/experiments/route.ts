import { z } from 'zod';
import { CampaignStatus, ExperimentVerdict } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { readExperiment } from '@/lib/acquire/experiments';
import { moderateText } from '@/lib/moderation';

export const runtime = 'nodejs';

const createSchema = z.object({
  hypothesis: z.string().trim().min(10).max(400),
  metric: z.string().trim().min(3).max(160),
  target: z.number().min(0).max(1_000_000),
  channel: z.string().trim().max(60).optional().or(z.literal('')),
  days: z.number().int().min(1).max(30).default(7),
});

const closeSchema = z.object({
  id: z.string().uuid(),
  actual: z.number().min(0).max(1_000_000),
  sample: z.number().int().min(0).max(1_000_000).nullish(),
  nextChange: z.string().trim().min(3).max(400),
});

async function currentCampaign(userId: string) {
  return prisma.campaign.findFirst({
    where: { userId, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
}

/**
 * Starting an experiment, which means committing to a number in advance.
 *
 * One running at a time. Two simultaneous changes to the same funnel cannot be
 * told apart afterwards - whichever way the number moves, you learn nothing
 * about which change moved it, and the week is spent.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'experiment_start', 20, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, createSchema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  const campaign = await currentCampaign(user.id);
  if (!campaign) return fail(404, 'no_campaign', 'Start a campaign before running experiments on it.');

  const running = await prisma.experiment.findFirst({
    where: { campaignId: campaign.id, verdict: ExperimentVerdict.RUNNING },
  });
  if (running) {
    return fail(
      409,
      'experiment_running',
      'One at a time. Two changes at once cannot be told apart afterwards — close the running one first.',
      { experimentId: running.id },
    );
  }

  const moderation = await moderateText([input.hypothesis, input.metric].join('\n'), {
    surface: 'private',
  });
  if (moderation.flagged && !moderation.selfHarm) {
    return fail(422, 'moderation', 'That cannot be saved. Describe the change and the number.');
  }

  const experiment = await prisma.experiment.create({
    data: {
      campaignId: campaign.id,
      hypothesis: input.hypothesis,
      metric: input.metric,
      target: input.target,
      channel: input.channel || null,
      endsAt: new Date(Date.now() + input.days * 86_400_000),
    },
  });

  return ok({ experiment });
});

/**
 * Closing one. The verdict is computed, not chosen.
 *
 * Letting somebody pick their own verdict turns the whole exercise into a diary
 * - the number was written down in advance precisely so that the reading of it
 * is not a matter of mood on the day. `nextChange` is required for the same
 * reason: a result nobody acts on was not worth the week.
 */
export const PATCH = handler(async (req) => {
  const user = await requireUser();

  const parsed = await parseBody(req, closeSchema);
  if (!parsed.ok) return parsed.response;
  const { id, actual, sample, nextChange } = parsed.data;

  const campaign = await currentCampaign(user.id);
  if (!campaign) return fail(404, 'no_campaign', 'No campaign is open.');

  const existing = await prisma.experiment.findFirst({
    where: { id, campaignId: campaign.id },
  });
  if (!existing) return fail(404, 'not_found', 'That experiment is not on this campaign.');
  if (existing.verdict !== ExperimentVerdict.RUNNING) {
    return fail(409, 'already_closed', 'That one is already closed.');
  }

  const reading = readExperiment({ target: existing.target, actual, sample });

  const experiment = await prisma.experiment.update({
    where: { id },
    data: {
      actual,
      nextChange,
      verdict: ExperimentVerdict[reading.verdict],
      closedAt: new Date(),
    },
  });

  return ok({ experiment, reading });
});
