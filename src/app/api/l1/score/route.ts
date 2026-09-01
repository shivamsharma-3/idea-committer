import { z } from 'zod';
import { Budget } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { scoreIdea } from '@/lib/scoring';
import { experienceSchema } from '@/lib/experience';
import { moderateText } from '@/lib/moderation';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

const schema = z.object({
  sessionId: z.string().min(8).max(64),
  /** Either a free-text idea, or a library idea id, or both. */
  idea: z.string().trim().min(20).max(500).optional(),
  ideaLibraryId: z.string().uuid().optional(),
  /** Asked before scoring anything, library idea or not. */
  experienceLevel: experienceSchema.optional(),
  dailyHours: z.number().int().min(1).max(16).optional(),
  budget: z.nativeEnum(Budget).optional(),
});

/**
 * Screen 2. Scores an idea across the five v2.1 dimensions.
 *
 * Rate limited to three per IP per hour. That is the spec's number and it is
 * about cost, not about discouraging anyone: a library idea can be re-scored
 * for free from its own page.
 */
export const POST = handler(async (req) => {
  const limited = await enforceRateLimit(req, 'l1_score', 3, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  if (!input.idea && !input.ideaLibraryId) {
    return fail(400, 'invalid_input', 'Send an idea or pick one from the library.');
  }

  const idea = input.ideaLibraryId
    ? await prisma.ideaLibrary.findFirst({ where: { id: input.ideaLibraryId, isActive: true } })
    : null;

  if (input.ideaLibraryId && !idea) {
    return fail(404, 'not_found', 'That idea is no longer in the library.');
  }

  const ideaText = input.idea ?? `${idea!.name}. ${idea!.description}`;

  // Free-text goes through moderation before it reaches the model or the
  // database. A library idea is ours and does not need checking.
  if (input.idea) {
    const moderation = await moderateText(input.idea, { surface: 'private' });
    if (moderation.flagged && !moderation.selfHarm) {
      return fail(
        422,
        'moderation',
        'We cannot score that one. Try describing the idea itself rather than the people involved.',
      );
    }
  }

  const user = await getCurrentUser();

  const quitRate =
    idea && idea.attemptCount > 0 ? idea.quitCount / idea.attemptCount : null;

  const result = await scoreIdea({
    ideaText,
    idea,
    skills: user?.skills ?? [],
    dailyHours: input.dailyHours ?? user?.dailyHours ?? null,
    budget: input.budget ?? user?.budget ?? null,
    experienceLevel: input.experienceLevel ?? null,
    quitRate,
    attemptCount: idea?.attemptCount ?? 0,
  });

  const row = await prisma.l1Score.create({
    data: {
      sessionId: input.sessionId,
      ideaText,
      ideaLibraryId: idea?.id ?? null,
      clarityScore: result.scores.clarity,
      fitScore: result.scores.fit,
      marketScore: result.scores.market,
      speedScore: result.scores.speed,
      riskScore: result.scores.risk,
      totalScore: result.total,
      interpretation: result.interpretation,
      warnings: result.warnings,
      followUp:
        input.experienceLevel || input.dailyHours
          ? { experienceLevel: input.experienceLevel ?? null, dailyHours: input.dailyHours ?? null }
          : undefined,
    },
  });

  await track('l1_score_created', {
    sessionId: input.sessionId,
    userId: user?.id,
    props: {
      total: result.total,
      source: result.source,
      fromLibrary: Boolean(idea),
      ideaLibraryId: idea?.id ?? null,
    },
  });

  return ok({
    scoreId: row.id,
    scores: result.scores,
    total: result.total,
    interpretation: result.interpretation,
    warnings: result.warnings,
    degraded: result.source === 'heuristic',
  });
});
