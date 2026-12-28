import { z } from 'zod';
import { Budget } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { rememberScore } from '@/lib/score-claim';
import { isAdmin } from '@/lib/admin';
import { commitmentScore, scoreIdea } from '@/lib/scoring';
import { normaliseTarget } from '@/lib/plan';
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
  /*
   * The onboarding answers, when this score is being run from /begin.
   *
   * They arrive here rather than at a second endpoint because the commitment
   * score is not a separate calculation - it is the same score projected onto
   * axes that have consequences, and two of those axes are these answers. A
   * parallel /begin scoring route would have been a second thing doing the
   * same job, drifting from this one the first time either changed.
   */
  seriousness: z.enum(['EXPLORING', 'WANT_IT', 'COMMITTED']).optional(),
  dailyMinutes: z.number().int().min(10).max(720).optional(),
  targetDays: z.number().int().min(1).max(120).optional(),
});

/**
 * Screen 2. Scores an idea across the five v2.1 dimensions.
 *
 * Rate limited to three per IP per hour. That is the spec's number and it is
 * about cost, not about discouraging anyone: a library idea can be re-scored
 * for free from its own page.
 */
export const POST = handler(async (req) => {
  const admin = await isAdmin();
  if (!admin) {
    const limited = await enforceRateLimit(req, 'l1_score', 3, 3600);
    if (limited) return limited;
  }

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

  const quitRate = idea && idea.attemptCount > 0 ? idea.quitCount / idea.attemptCount : null;

  const market=idea?.research as import('@/lib/market-scan').Opportunity|null;
  const result = await scoreIdea({
    researchBrief:market? [market.mode,market.authors+' separate askers. No confirmed sales.',market.equipment,market.trial,'Do not reward an untested price. Check feasibility within time and budget.'].join(' '):undefined,
    ideaText,
    idea,
    skills: user?.skills ?? [],
    dailyHours: input.dailyMinutes
      ? input.dailyMinutes / 60
      : (input.dailyHours ?? user?.dailyHours ?? null),
    budget: input.budget ?? user?.budget ?? null,
    experienceLevel: input.experienceLevel ?? null,
    quitRate,
    attemptCount: idea?.attemptCount ?? 0,
  });

  /*
   * The commitment score. Costs nothing extra: two axes are already scored,
   * and the other three come from provenance and from what they told us in
   * onboarding, both of which code knows better than a model would.
   */
  const targetDays = normaliseTarget(input.targetDays ?? null);
  const commitment = commitmentScore(
    result.scores,
    {
      provenance: idea ? (idea.sourceUrl ? 'library_sourced' : 'library_unsourced') : 'own_idea',
      hasSuccessExamples: !market && Array.isArray(idea?.successExamples) && idea.successExamples.length > 0,
      attemptCount: idea?.attemptCount ?? 0,
      quitRate,
      seriousness: input.seriousness ?? null,
      isOwnIdea: !idea,
      targetDays,
      dailyMinutes: input.dailyMinutes ?? null,
    },
    result,
  );

  const row = await prisma.l1Score.create({
    data: {
      userId: user?.id,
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
      demandScore: commitment.scores.demand,
      feasibilityScore: commitment.scores.feasibility,
      timeScore: commitment.scores.time,
      evidenceScore: commitment.scores.evidence,
      motivationScore: commitment.scores.motivation,
      confidence: commitment.confidence,
      biggestUnknown: commitment.biggestUnknown,
      firstMove: commitment.firstMove,
      /*
       * The onboarding answers ride here until an account exists.
       *
       * There is no sprint to hold them yet - the person has not registered -
       * and this row is the only thing that survives the magic-link round
       * trip. Setup reads them straight back out, which is what makes the
       * four questions actually construct the first commitment rather than
       * being asked twice.
       */
      followUp: {
        experienceLevel: input.experienceLevel ?? null,
        dailyHours: input.dailyHours ?? null,
        seriousness: input.seriousness ?? null,
        dailyMinutes: input.dailyMinutes ?? null,
        targetDays,
      },
    },
  });

  if (!user) await rememberScore(row.id);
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
    commitment,
    source: result.source,
    degraded: result.source === 'heuristic',
  });
});
