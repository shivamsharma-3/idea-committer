import { ProofStatus, ProofVerdict, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { proofSchema } from '@/lib/validation';
import { loadOwnedTask } from '@/lib/sprint';
import { consequenceOf, reviewProof } from '@/lib/adjudicate';
import { MAX_RESUBMISSIONS, SUSPICION_WINDOW_HOURS } from '@/lib/phases';
import { moderateText, runSelfHarmProtocol } from '@/lib/moderation';
import { countryFromRequest } from '@/lib/crisis';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Proof submission. The one place a day can be marked done.
 *
 * The four verdicts are not four flavours of "no". They carry different
 * costs, and collapsing them would break the product's central promise that
 * an honest attempt is never punished:
 *
 *   APPROVED               the day is done
 *   REJECTED_INSUFFICIENT  right work, not enough of it - resubmit, no cost
 *   REJECTED_IRRELEVANT    not this task - the day is missed
 *   REJECTED_SUSPICIOUS    one hour to clarify before it counts as missed
 *
 * Running out of resubmissions does NOT miss the day. The task stays open
 * until its own deadline and the sweeper decides, because "the reviewer
 * disagreed with you twice" and "you did not turn up" are different failures.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'proof', 30, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, proofSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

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
  if (task.resubmissionsLeft <= 0 && task.proofStatus === ProofStatus.REJECTED) {
    return fail(409, 'no_resubmissions', 'You have used both resubmissions for this task.');
  }

  // ---- Safety first -------------------------------------------------------
  // Free text reaches a model either way; distress in it outranks the task.
  if (body.content) {
    const moderation = await moderateText(body.content, { surface: 'private' });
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
  }

  const isResubmission = task.proofStatus === ProofStatus.REJECTED;

  const submission = await prisma.proofSubmission.create({
    data: {
      taskId: task.id,
      userId: user.id,
      proofType: body.proofType,
      proofContent: body.content || null,
      storageUrl: body.storageUrl,
      isResubmission,
    },
  });

  await track('task_proof_submitted', {
    userId: user.id,
    sprintId: task.sprintId,
    props: { dayNumber: task.dayNumber, proofType: body.proofType, isResubmission },
  });

  const review = await reviewProof({
    taskTitle: task.taskTitle,
    taskDescription: task.taskDescription,
    deliverable: task.deliverable,
    phase: task.phase,
    proofType: body.proofType,
    proofContent: body.content || null,
    proofUrl: body.storageUrl,
    isResubmission,
    userApproach: task.userApproach,
  });

  const consequence = consequenceOf(review.verdict);
  const now = new Date();

  const proofStatus =
    review.verdict === ProofVerdict.APPROVED ? ProofStatus.APPROVED : ProofStatus.REJECTED;

  await prisma.proofSubmission.update({
    where: { id: submission.id },
    data: { status: proofStatus, verdict: review.verdict, reviewNote: review.note },
  });

  // ---- Apply the consequence ---------------------------------------------
  const taskUpdate = {
    proofType: body.proofType,
    proofContent: body.content || null,
    proofStorageUrl: body.storageUrl,
    proofStatus,
    proofReviewNote: review.note,
  } as const;

  if (consequence === 'complete') {
    await prisma.$transaction([
      prisma.executionTask.update({
        where: { id: task.id },
        data: { ...taskUpdate, status: TaskStatus.COMPLETED, completedAt: now },
      }),
      // A completed day clears the streak. The sweeper recomputes this too,
      // but the dashboard should not show a stale warning until it next runs.
      prisma.sprint.update({
        where: { id: task.sprintId },
        data: { consecutiveMisses: 0, reviewOpenedAt: null },
      }),
    ]);
  } else if (consequence === 'missed') {
    await prisma.executionTask.update({
      where: { id: task.id },
      data: { ...taskUpdate, status: TaskStatus.MISSED, missedAt: now },
    });
  } else if (consequence === 'clarify') {
    await prisma.executionTask.update({
      where: { id: task.id },
      data: {
        ...taskUpdate,
        status: TaskStatus.IN_PROGRESS,
        suspicionDeadline: new Date(now.getTime() + SUSPICION_WINDOW_HOURS * 3_600_000),
      },
    });
  } else {
    await prisma.executionTask.update({
      where: { id: task.id },
      data: {
        ...taskUpdate,
        status: TaskStatus.IN_PROGRESS,
        resubmissionsLeft: Math.max(0, task.resubmissionsLeft - 1),
      },
    });
  }

  await track('task_proof_reviewed', {
    userId: user.id,
    sprintId: task.sprintId,
    props: {
      dayNumber: task.dayNumber,
      verdict: review.verdict,
      consequence,
      source: review.source,
    },
  });

  return ok({
    verdict: review.verdict,
    consequence,
    note: review.note,
    resubmissionsLeft:
      consequence === 'resubmit' ? Math.max(0, task.resubmissionsLeft - 1) : task.resubmissionsLeft,
    maxResubmissions: MAX_RESUBMISSIONS,
  });
});
