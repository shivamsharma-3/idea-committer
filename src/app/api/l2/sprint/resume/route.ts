import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { resumeSprint } from '@/lib/pause';

export const runtime = 'nodejs';

/**
 * Coming back.
 *
 * The whole point is in `resumeSprint`: every day that has not happened yet is
 * re-dated from the next check-in slot, so a fortnight away does not hand back
 * a sprint with a fortnight of missed days and an open review.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'sprint_resume', 10, 3600);
  if (limited) return limited;

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.PAUSED },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  if (!sprint) return fail(404, 'not_found', 'You have no paused sprint.');

  const result = await resumeSprint(sprint.id, user.id, false);
  if (!result) return fail(409, 'not_paused', 'That sprint is not paused.');

  return ok(result);
});
