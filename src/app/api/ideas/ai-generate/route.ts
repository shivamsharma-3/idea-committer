import { z } from 'zod';
import { Budget } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { generateIdeas } from '@/lib/ideas';
import { isLlmConfigured } from '@/lib/openai';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 90;

const schema = z.object({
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

  if (!isLlmConfigured()) {
    return fail(
      503,
      'llm_unavailable',
      'Idea generation needs the model, and it is not configured here. The idea library still works.',
    );
  }

  const sessionLimit = await enforceRateLimit(req, `idea_generate_session:${input.sessionId}`, 5, 3600);
  if (sessionLimit) return sessionLimit;

  const ideas = await generateIdeas(
    {
      skills: input.skills,
      dailyHours: input.dailyHours,
      budget: input.budget,
      enjoys: input.enjoys,
      problemFocus: input.problemFocus,
    },
    { avoid: input.avoid, refinement: input.refinement },
  );

  if (!ideas) {
    return fail(
      503,
      'generation_failed',
      'We could not generate ideas just now. Try again, or pick from the library.',
    );
  }

  const user = await getCurrentUser();

  // Kept so a later sprint can explain why this idea was suggested, and so
  // the model can be told what not to repeat on regenerate.
  const preference = await prisma.userIdeaPreference.create({
    data: {
      userId: user?.id ?? null,
      sessionId: input.sessionId,
      answers: {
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
