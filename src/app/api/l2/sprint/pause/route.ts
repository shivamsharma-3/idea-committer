import { z } from 'zod';
import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { MAX_PAUSES, MAX_PAUSE_DAYS } from '@/lib/phases';

export const runtime = 'nodejs';

/**
 * Pause and resume.
 *
 * The gap this fills: before it, a fortnight of illness had exactly two
 * outcomes - burn the three skips and then start missing days into a failed
 * sprint, or quit and take a 90-day ban. Neither is the right answer to
 * "something happened", and both push someone towards the behaviour this
 * product exists to prevent.
 *
 * A paused sprint is invisible to both crons: no task emails, no missed-day
 * sweeping, no escalation. Proof cannot be submitted either, because
 * `loadOwnedTask` requires ACTIVE - pausing stops the clock in both
 * directions rather than being a free head start.
 *
 * One pause, capped at two weeks, and the lifecycle sweep resumes it
 * automatically at the ceiling so a sprint cannot sit in limbo indefinitely.
 */

const pauseSchema = z.object({
  reason: z.string().trim().max(500).default(''),
});

export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'sprint_pause', 10, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, pauseSchema);
  if (!parsed.ok) return parsed.response;

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
  });
  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');

  const used = await prisma.analyticsEvent.count({
    where: { sprintId: sprint.id, name: 'sprint_paused' },
  });
  if (used >= MAX_PAUSES) {
    return fail(
      409,
      'no_pauses_left',
      `A sprint can be paused once. If something has happened, a skip covers a single day, and you can still stop the sprint.`,
    );
  }

  const now = new Date();
  const resumeBy = new Date(now.getTime() + MAX_PAUSE_DAYS * 86_400_000);

  await prisma.$transaction([
    prisma.sprint.update({
      where: { id: sprint.id },
      data: { status: SprintStatus.PAUSED },
    }),
    prisma.analyticsEvent.create({
      data: {
        name: 'sprint_paused',
        userId: user.id,
        sprintId: sprint.id,
        props: {
          pausedAt: now.toISOString(),
          resumeBy: resumeBy.toISOString(),
          day: sprint.currentDay,
          reason: parsed.data.reason.slice(0, 500),
        },
      },
    }),
  ]);

  return ok({ paused: true, resumeBy, maxPauseDays: MAX_PAUSE_DAYS });
});
