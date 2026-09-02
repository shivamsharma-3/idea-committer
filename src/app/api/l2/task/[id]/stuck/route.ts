import { TaskStatus, type Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { stuckSchema } from '@/lib/validation';
import { loadOwnedTask } from '@/lib/sprint';
import { helpWithBlock } from '@/lib/adjudicate';
import { rulesFor } from '@/lib/phases';
import { moderateText, runSelfHarmProtocol } from '@/lib/moderation';
import { countryFromRequest } from '@/lib/crisis';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * "I am stuck." Unblocking, not absolution: the task stays open and the day
 * still has to be proved.
 *
 * The help is appended to `helpNotes` rather than replacing it, so a second
 * question does not erase the answer to the first - people come back to these
 * hours later, and losing the earlier answer is the thing that sends someone
 * to a skip request instead.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'stuck', 20, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, stuckSchema);
  if (!parsed.ok) return parsed.response;
  const { blockDescription } = parsed.data;

  const loaded = await loadOwnedTask(user.id, id);
  if (!loaded.ok) {
    if (loaded.reason === 'not_found') return fail(404, 'not_found', 'No such task.');
    if (loaded.reason === 'sprint_over') return fail(409, 'sprint_over', 'That sprint is not running.');
    return fail(409, 'locked', 'That day has not started yet.');
  }
  const { task } = loaded;

  const moderation = await moderateText(blockDescription, { surface: 'private' });
  if (moderation.selfHarm) {
    const { response } = await runSelfHarmProtocol({
      userId: user.id,
      sprintId: task.sprintId,
      taskId: task.id,
      categories: moderation.categories,
      countryCode: countryFromRequest(req),
    });
    return ok({ paused: true, message: response });
  }

  // Hours left in the day, so the help can offer a 15-minute version when the
  // block is time rather than knowledge.
  const hoursLeft = task.dueAt
    ? Math.max(0, Math.round((task.dueAt.getTime() + 86_400_000 - Date.now()) / 3_600_000))
    : 8;

  const { help, source } = await helpWithBlock({
    taskTitle: task.taskTitle,
    taskDescription: task.taskDescription,
    deliverable: task.deliverable,
    recommendedTool: task.aiRecommended === 'PAID' ? task.toolPaid : task.toolFree,
    phase: task.phase,
    block: blockDescription,
    hoursLeft,
  });

  const notes = Array.isArray(task.helpNotes) ? task.helpNotes : [];
  const entry = { askedAt: new Date().toISOString(), block: blockDescription, help };

  await prisma.$transaction([
    prisma.stuckDay.create({
      data: {
        taskId: task.id,
        userId: user.id,
        blockDescription,
        aiHelpProvided: help,
      },
    }),
    prisma.executionTask.update({
      where: { id: task.id },
      data: {
        helpNotes: [...notes, entry] as unknown as Prisma.InputJsonValue,
        ...(task.status === TaskStatus.UNLOCKED ? { status: TaskStatus.IN_PROGRESS } : {}),
      },
    }),
    prisma.sprint.update({
      where: { id: task.sprintId },
      data: { stuckDayCount: { increment: 1 } },
    }),
  ]);

  await track('task_stuck', {
    userId: user.id,
    sprintId: task.sprintId,
    props: { dayNumber: task.dayNumber, source },
  });

  return ok({ help, style: rulesFor(task.phase).stuckHelpStyle });
});
