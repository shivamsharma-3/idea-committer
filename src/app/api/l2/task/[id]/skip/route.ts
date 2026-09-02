import { SkipDecision, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { skipRequestSchema } from '@/lib/validation';
import { dueDates, loadOwnedTask } from '@/lib/sprint';
import { evaluateSkip } from '@/lib/adjudicate';
import { MAX_SKIPS } from '@/lib/phases';
import { moderateText, runSelfHarmProtocol } from '@/lib/moderation';
import { countryFromRequest } from '@/lib/crisis';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Skip requests. Three per sprint, and a genuine emergency never counts
 * against them being granted (see AUTO_APPROVE in adjudicate.ts).
 *
 * An approved skip pushes every remaining task back by one scheduled day
 * rather than deleting the task. Deleting it would quietly shorten the plan,
 * so the sprint would end with work that was promised and never done -
 * a skip is time, not forgiveness.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'skip', 10, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, skipRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { reason } = parsed.data;

  const loaded = await loadOwnedTask(user.id, id);
  if (!loaded.ok) {
    if (loaded.reason === 'not_found') return fail(404, 'not_found', 'No such task.');
    if (loaded.reason === 'sprint_over') return fail(409, 'sprint_over', 'That sprint is not running.');
    return fail(409, 'locked', 'That day has not started yet.');
  }
  const { task } = loaded;
  const sprint = task.sprint;

  if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN) {
    return fail(409, 'already_done', 'That day is already done.');
  }

  const moderation = await moderateText(reason, { surface: 'private' });
  if (moderation.selfHarm) {
    const { response } = await runSelfHarmProtocol({
      userId: user.id,
      sprintId: sprint.id,
      taskId: task.id,
      categories: moderation.categories,
      countryCode: countryFromRequest(req),
    });
    return ok({ paused: true, message: response });
  }

  const prior = await prisma.skipRequest.findMany({
    where: { sprintId: sprint.id },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { reason: true },
  });

  const result = await evaluateSkip({
    reason,
    phase: task.phase,
    skipsRemaining: Math.max(0, MAX_SKIPS - sprint.skipsUsed),
    skipsUsed: sprint.skipsUsed,
    priorReasons: prior.map((p) => p.reason),
    currentTaskTitle: task.taskTitle,
    currentTaskDeliverable: task.deliverable,
  });

  await prisma.skipRequest.create({
    data: {
      userId: user.id,
      sprintId: sprint.id,
      taskId: task.id,
      reason,
      decision: result.decision,
      note: result.note,
      microTaskOffered: result.decision === SkipDecision.CONDITIONAL,
      microTask: result.microTask,
    },
  });

  if (result.decision === SkipDecision.APPROVED) {
    await grantSkip(sprint.id, task.id, task.dayNumber);
  }

  await track('task_skip_requested', {
    userId: user.id,
    sprintId: sprint.id,
    props: { dayNumber: task.dayNumber, decision: result.decision, source: result.source },
  });

  return ok({
    decision: result.decision,
    note: result.note,
    microTask: result.microTask,
    skipsUsed: sprint.skipsUsed + (result.decision === SkipDecision.APPROVED ? 1 : 0),
    maxSkips: MAX_SKIPS,
  });
});

/**
 * Marks the day overridden and re-dates everything after it.
 *
 * `OVERRIDDEN` rather than `COMPLETED`: it counts as not-missed for the streak
 * and the sweeper, but the completion summary can still tell the difference
 * between thirty days done and twenty-seven done with three skipped.
 */
async function grantSkip(sprintId: string, taskId: string, dayNumber: number): Promise<void> {
  const later = await prisma.executionTask.findMany({
    where: { sprintId, dayNumber: { gt: dayNumber } },
    orderBy: { dayNumber: 'asc' },
  });

  const sprint = await prisma.sprint.findUniqueOrThrow({ where: { id: sprintId } });

  // Re-date from the day after the skipped one, honouring the schedule: on a
  // weekday sprint a Friday skip moves work to Monday, not Saturday.
  const from = new Date((later[0]?.dueAt ?? sprint.endDate ?? new Date()).getTime() + 86_400_000);
  const dates = dueDates(from, later.length, sprint);

  await prisma.$transaction([
    prisma.executionTask.update({
      where: { id: taskId },
      data: { status: TaskStatus.OVERRIDDEN, completedAt: new Date() },
    }),
    ...later.map((t, index) =>
      prisma.executionTask.update({
        where: { id: t.id },
        data: { dueAt: dates[index] ?? t.dueAt },
      }),
    ),
    prisma.sprint.update({
      where: { id: sprintId },
      data: {
        skipsUsed: { increment: 1 },
        consecutiveMisses: 0,
        ...(dates.length ? { endDate: dates[dates.length - 1] } : {}),
      },
    }),
  ]);
}
