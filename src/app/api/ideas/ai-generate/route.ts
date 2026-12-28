import { z } from 'zod';
import { costs, rankIdeas } from '@/lib/idea-ranking';
import { Budget } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { hmac } from '@/lib/crypto';
import { generateIdeas } from '@/lib/ideas';
import { isLlmConfigured } from '@/lib/openai';
import { simulatedPreview } from '@/lib/staging-policy.mjs';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 90;

const schema = z.object({
  workMode: z.enum(['remote', 'local', 'hybrid']).optional(),
  sessionId: z.string().min(8).max(64),
  skills: z.array(z.string().trim().min(1).max(40)).min(1).max(12),
  dailyHours: z.number().int().min(1).max(16),
  budget: z.nativeEnum(Budget),
  enjoys: z.string().trim().min(3).max(600),
  problemFocus: z.string().trim().max(600).optional(),
  /** Set on a regenerate: what was wrong with the previous batch. */
  refinement: z.string().trim().max(400).optional(),
  /** Names already shown, so a regenerate does not repeat itself. */
  avoid: z.array(z.string().max(120)).max(20).default([]),
});

/**
 * Tab B. Answers in, three to five ideas out.
 *
 * Generation is expensive and abusable, so it is limited harder than scoring:
 * five per session per hour, ten per IP.
 */
export const POST = handler(async (req) => {
  const limited = await enforceRateLimit(req, 'idea_generate_ip', 10, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  const allowed = costs[input.budget];
  async function libraryMatches() {
    // Offline suggestions remain traceable to an actual library entry.
    const rows = await prisma.ideaLibrary.findMany({
      where: {
        isActive: true,
        workMode: input.workMode,
        upfrontCost: { in: allowed },
        name: { notIn: input.avoid },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const ideas = rankIdeas(rows, input);
    if (!ideas.length)
      return fail(
        422,
        'no_matches',
        'No more ideas fit these constraints. Change your answers or browse the library.',
      );
    return ok({
      ideas,
      source: 'library',
    });
  }

  if (simulatedPreview(process.env) || !isLlmConfigured()) return libraryMatches();

  const sessionLimit = await enforceRateLimit(
    req,
    `idea_generate_session:${hmac(input.sessionId)}`,
    5,
    3600,
  );
  if (sessionLimit) return sessionLimit;

  const generated = await generateIdeas(
    {
      workMode: input.workMode,
      skills: input.skills,
      dailyHours: input.dailyHours,
      budget: input.budget,
      enjoys: input.enjoys,
      problemFocus: input.problemFocus,
    },
    { avoid: input.avoid, refinement: input.refinement },
  );

  // The model can suggest an unaffordable tool even with a budget in the prompt.
  const ideas = rankIdeas(generated ?? [], input, 5);
  if (!ideas.length) return libraryMatches();

  const user = await getCurrentUser();

  // Kept so a later sprint can explain why this idea was suggested, and so
  // the model can be told what not to repeat on regenerate.
  const preference = await prisma.userIdeaPreference.create({
    data: {
      userId: user?.id ?? null,
      sessionId: input.sessionId,
      answers: {
        workMode: input.workMode ?? null,
        skills: input.skills,
        dailyHours: input.dailyHours,
        budget: input.budget,
        enjoys: input.enjoys,
        problemFocus: input.problemFocus ?? null,
      },
      generated: ideas,
    },
  });

  // Remember the profile on the account: scoring and plan generation both
  // read it, and asking the same five questions twice is bad manners.
  if (user) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        skills: input.skills,
        dailyHours: input.dailyHours,
        budget: input.budget,
        interests: input.enjoys,
        problemFocus: input.problemFocus ?? null,
      },
    });
  }

  await track('l1_score_created', {
    sessionId: input.sessionId,
    userId: user?.id,
    props: { surface: 'ai_generate', count: ideas.length, regenerate: Boolean(input.refinement) },
  });

  return ok({ preferenceId: preference.id, ideas });
});
