import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { loadOwnedTask } from '@/lib/sprint';
import { track } from '@/lib/analytics';
import { MAX_RESUBMISSIONS } from '@/lib/phases';
import { z } from 'zod';

export const runtime = 'nodejs';

const requestSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

/**
 * Request extra submission attempts.
 *
 * If an automated check failed or a wrong link was provided by mistake,
 * a user can request more attempts rather than waiting or giving up.
 * Grants +2 attempts (or restores to at least MAX_RESUBMISSIONS), clears
 * any stale rejection lockout, and logs the request.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'request-resubmissions', 10, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, requestSchema);
  const reason = parsed.ok ? parsed.data.reason : undefined;

  const loaded = await loadOwnedTask(user.id, id);
  if (!loaded.ok) {
    if (loaded.reason === 'not_found') return fail(404, 'not_found', 'No such task.');
    if (loaded.reason === 'sprint_over') return fail(409, 'sprint_over', 'That sprint is not running.');
    return fail(409, 'locked', 'That day has not started yet.');
  }
  const { task } = loaded;

  if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN) {
    return fail(409, 'already_done', 'That day is already done.');
  }

  // Grant +2 attempts, ensuring at least MAX_RESUBMISSIONS (4)
  const newResubmissionsLeft = Math.max(task.resubmissionsLeft + 2, MAX_RESUBMISSIONS);

  const updated = await prisma.executionTask.update({
    where: { id: task.id },
    data: {
      resubmissionsLeft: newResubmissionsLeft,
      // Clear lockout / rejection state so the user has clean attempts
      proofStatus: null,
      proofReviewNote: null,
    },
  });

  await track('task_resubmissions_requested', {
    userId: user.id,
    sprintId: task.sprintId,
    props: {
      dayNumber: task.dayNumber,
      previousResubmissions: task.resubmissionsLeft,
      newResubmissions: newResubmissionsLeft,
      reason: reason ?? null,
    },
  });

  return ok({
    ok: true,
    resubmissionsLeft: updated.resubmissionsLeft,
    message: `Granted! You now have ${updated.resubmissionsLeft} submissions left.`,
  });
});
