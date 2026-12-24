import { z } from 'zod';
import { CampaignStatus, ProspectStage } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { moderateText } from '@/lib/moderation';

export const runtime = 'nodejs';

const createSchema = z.object({
  campaignId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  url: z
    .string()
    .trim()
    .url()
    .max(500)
    .regex(/^https?:\/\//i, 'Use an http or https profile link.')
    .optional()
    .or(z.literal('')),
  channel: z.string().trim().max(60).optional().or(z.literal('')),
  note: z.string().trim().max(600).optional().or(z.literal('')),
});

const updateSchema = z.object({
  id: z.string().uuid(),
  stage: z.nativeEnum(ProspectStage).optional(),
  note: z.string().trim().max(600).optional(),
});

/** The campaign a prospect belongs to, or null. */
async function currentCampaign(userId: string) {
  return prisma.campaign.findFirst({
    where: { userId, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
}

/**
 * One named person, added by hand.
 *
 * Not scraped and not generated. The `note` field is the sentence they wrote,
 * copied by the person doing the outreach, and it is the field that makes the
 * difference between a message that reads as addressed to somebody and one that
 * reads as addressed to a list. A model filling it in would defeat the point of
 * having it.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'prospect_add', 200, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, createSchema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  const campaign = await currentCampaign(user.id);
  if (!campaign) return fail(404, 'no_campaign', 'Start a campaign before adding people to it.');

  if (input.campaignId && campaign.id !== input.campaignId)
    return fail(409, 'changed', 'Your campaign changed. Reload the list.');
  if (input.note) {
    const moderation = await moderateText(input.note, { surface: 'private' });
    if (moderation.flagged && !moderation.selfHarm) {
      return fail(
        422,
        'moderation',
        'That note cannot be saved. Keep it to what they said about the problem.',
      );
    }
  }

  const prospect = await prisma.prospect.create({
    data: {
      campaignId: campaign.id,
      name: input.name,
      url: input.url || null,
      channel: input.channel || null,
      note: input.note || null,
    },
  });

  return ok({ prospect });
});

/**
 * Moving somebody along, or marking them dead.
 *
 * The timestamps are set on first arrival at a stage and never cleared, because
 * a prospect who later goes dead still WAS contacted and still DID reply - and
 * a funnel that forgets that improves every time somebody says no.
 */
export const PATCH = handler(async (req) => {
  const user = await requireUser();

  const parsed = await parseBody(req, updateSchema);
  if (!parsed.ok) return parsed.response;
  const { id, stage, note } = parsed.data;

  const campaign = await currentCampaign(user.id);
  if (!campaign) return fail(404, 'no_campaign', 'No campaign is open.');

  const existing = await prisma.prospect.findFirst({
    where: { id, campaignId: campaign.id },
  });
  if (!existing) return fail(404, 'not_found', 'That person is not on your list.');

  if (note) {
    const moderation = await moderateText(note, { surface: 'private' });
    if (moderation.flagged && !moderation.selfHarm)
      return fail(422, 'moderation', 'That note cannot be saved.');
  }
  const reached = (target: ProspectStage) =>
    stage != null && RANK[stage] >= RANK[target] && stage !== ProspectStage.DEAD;

  const prospect = await prisma.prospect.update({
    where: { id },
    data: {
      ...(stage ? { stage } : {}),
      ...(note !== undefined ? { note: note || null } : {}),
      ...(existing.contactedAt == null && reached(ProspectStage.CONTACTED)
        ? { contactedAt: new Date() }
        : {}),
      ...(existing.repliedAt == null && reached(ProspectStage.REPLIED)
        ? { repliedAt: new Date() }
        : {}),
    },
  });

  return ok({ prospect });
});

export const DELETE = handler(async (req) => {
  const user = await requireUser();

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return fail(400, 'missing_id', 'Which one?');

  const campaign = await currentCampaign(user.id);
  if (!campaign) return fail(404, 'no_campaign', 'No campaign is open.');

  const deleted = await prisma.prospect.deleteMany({ where: { id, campaignId: campaign.id } });
  if (deleted.count === 0) return fail(404, 'not_found', 'That person is not on your list.');

  return ok({ deleted: id });
});

/** Ladder position, for deciding which timestamps a move has passed through. */
const RANK: Record<ProspectStage, number> = {
  FOUND: 0,
  CONTACTED: 1,
  REPLIED: 2,
  CONVERSATION: 3,
  TRIAL: 4,
  ACTIVE: 5,
  PAYING: 6,
  DEAD: -1,
};
