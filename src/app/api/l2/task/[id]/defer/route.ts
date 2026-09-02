import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { loadOwnedTask } from '@/lib/sprint';
import { deferTask, MAX_DEFERS_PER_SPRINT } from '@/lib/defer';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';

/**
 * "Not this one today."
 *
 * Swaps the open day with the earliest later day that can legally take its
 * place. The sprint keeps the same number of days and the same amount of work;
 * only the order changes, and only where the dependency graph allows it.
 *
 * No model is involved and nothing is judged. There is no honest question to
 * ask here - either a later day's dependencies are already met, in which case
 * it can be done today, or they are not, in which case no verdict about the
 * person's reasons would change that.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'task_defer', 12, 3600);
  if (limited) return limited;

  const loaded = await loadOwnedTask(user.id, id);
  if (!loaded.ok) {
    if (loaded.reason === 'not_found') return fail(404, 'not_found', 'No such task.');
    if (loaded.reason === 'sprint_over') {
      return fail(409, 'sprint_over', 'That sprint is not running.');
    }
    return fail(409, 'locked', 'That day has not started yet.');
  }

  const sprint = await prisma.sprint.findFirst({
    where: { id: loaded.task.sprintId, status: SprintStatus.ACTIVE },
  });
  if (!sprint) return fail(409, 'sprint_over', 'That sprint is not running.');

  const outcome = await deferTask(sprint, loaded.task.id);

  if (!outcome.ok) {
    // 409 rather than 400: the request was well formed, the plan's shape is
    // what refused it, and the message says which part.
    return fail(409, outcome.reason, outcome.message);
  }

  await track('task_deferred', {
    userId: user.id,
    sprintId: sprint.id,
    props: { from: loaded.task.dayNumber, to: outcome.movedTo },
  });

  return ok({
    movedTo: outcome.movedTo,
    swappedWith: outcome.swappedWith,
    maxDefers: MAX_DEFERS_PER_SPRINT,
  });
});
