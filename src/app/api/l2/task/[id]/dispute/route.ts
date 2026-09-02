import { ApproachDecision } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { disputeSchema } from '@/lib/validation';
import { loadOwnedTask } from '@/lib/sprint';
import { evaluateDispute } from '@/lib/adjudicate';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * "I want to do this a different way."
 *
 * The user always wins the argument in the end - the verdict changes what they
 * are told, never whether they are allowed. What it does change is what the
 * proof reviewer grades against: once an approach is recorded, the deliverable
 * is judged on their terms rather than the plan's, which is the only way an
 * override can be honoured rather than merely tolerated.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'dispute', 20, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, disputeSchema);
  if (!parsed.ok) return parsed.response;
  const { argument } = parsed.data;

  const loaded = await loadOwnedTask(user.id, id);
  if (!loaded.ok) {
    if (loaded.reason === 'not_found') return fail(404, 'not_found', 'No such task.');
    if (loaded.reason === 'sprint_over') return fail(409, 'sprint_over', 'That sprint is not running.');
    return fail(409, 'locked', 'That day has not started yet.');
  }
  const { task } = loaded;

  const recommendedTool = task.aiRecommended === 'PAID' ? task.toolPaid : task.toolFree;

  const result = await evaluateDispute({
    taskTitle: task.taskTitle,
    deliverable: task.deliverable,
    recommendedApproach: task.taskDescription,
    recommendedTool,
    userApproach: argument,
    phase: task.phase,
    estimatedHours: task.estimatedHours,
  });

  const decision =
    result.decision === 'USER_BETTER'
      ? ApproachDecision.USER_ACCEPTED
      : result.decision === 'RECOMMENDED_BETTER'
        ? ApproachDecision.RECOMMENDED_ACCEPTED
        : ApproachDecision.USER_FORCED;

  await prisma.$transaction([
    prisma.executionTask.update({
      where: { id: task.id },
      data: {
        userApproach: argument,
        userApproachReason: result.explanation,
        aiApproachDecision: decision,
      },
    }),
    prisma.sprint.update({
      where: { id: task.sprintId },
      data: { approachOverrides: { increment: 1 } },
    }),
  ]);

  await track('task_disputed', {
    userId: user.id,
    sprintId: task.sprintId,
    props: { dayNumber: task.dayNumber, decision: result.decision, source: result.source },
  });

  return ok({
    decision: result.decision,
    explanation: result.explanation,
    // Said plainly, because a verdict that reads like a refusal when it is not
    // one is how people end up abandoning a task they were free to do anyway.
    stillYourCall: true,
  });
});
