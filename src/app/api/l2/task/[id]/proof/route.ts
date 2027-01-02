import { ProofStatus, ProofType, ProofVerdict, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { proofSchema } from '@/lib/validation';
import { loadOwnedTask } from '@/lib/sprint';
import { consequenceOf, reviewProof } from '@/lib/adjudicate';
import { readChecks, verifyProof } from '@/lib/verify';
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

  /*
   * Machine checks first.
   *
   * Most days can be settled without a model at all: the URL resolves or it
   * does not, the text is on the page or it is not. That matters three ways.
   * It is free, where a model review is about two thousand tokens against a
   * daily allowance of two hundred thousand shared with plan generation. It is
   * instant. And its verdict is a fact rather than an opinion, which is the
   * difference between "your page returns 404" and "the reviewer was not
   * convinced" when somebody disputes a rejection.
   *
   * The model still runs whenever the checks cannot decide - no checks were
   * written, the link was unreachable, the page renders in the browser. Failing
   * open like this is deliberate: wrongly rejecting real work is much worse
   * than spending a few tokens.
   */
  const checks = readChecks(task.checks);
  let rawContent = body.content.trim();
  if (body.proofType === ProofType.URL && rawContent && !rawContent.startsWith('http://') && !rawContent.startsWith('https://')) {
    if (rawContent.includes('.') && !rawContent.includes(' ')) {
      rawContent = `https://${rawContent}`;
    }
  }
  const submittedUrl = body.storageUrl ?? (isHttpUrl(rawContent) ? rawContent : null);
  const machine = await verifyProof(checks, {
    url: submittedUrl,
    text: rawContent,
    taskTitle: task.taskTitle,
    deliverable: task.deliverable,
  });

  // A length or heading check proves structure only. Review the substance of written work.
  const written = task.proofKind === 'DOCUMENT' && body.proofType === ProofType.TEXT && !submittedUrl;
  const verified = machine.verdict === 'verified' && !written;
  const isResubmission = task.proofStatus === ProofStatus.REJECTED;

  // If resubmissions are exhausted, only machine-verified proof can clear the task
  // while the day stays open. An unverified attempt is blocked from spending tokens.
  if (task.resubmissionsLeft <= 0 && isResubmission && !verified) {
    return fail(409, 'no_resubmissions', 'You have used all resubmission attempts for this task. You can request more attempts below.');
  }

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

  const review =
    verified
      ? {
          verdict: ProofVerdict.APPROVED,
          note: machine.summary,
          source: 'checks' as const,
        }
      : machine.verdict === 'rejected'
        ? {
            /*
             * A failed check is INSUFFICIENT, never IRRELEVANT. The proof was
             * about the right thing - it just did not meet a stated condition,
             * and the person can fix it and resubmit. Costing them the day for
             * a missing form field would be a punishment the deliverable never
             * warned about.
             */
            verdict: ProofVerdict.REJECTED_INSUFFICIENT,
            note: machine.summary,
            source: 'checks' as const,
          }
        : await reviewProof({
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

  /*
   * Two of the six north-star events, and they are deliberately separate.
   *
   * `deliverable_completed` is "a day closed". `deliverable_verified` is "a
   * PROGRAM confirmed the thing exists" - a fact rather than a reviewer's
   * opinion. Collapsing them would hide the number that actually matters as
   * this scales: how much of the proof in this product is checkable at all.
   */
  if (consequence === 'complete') {
    await track('deliverable_completed', {
      userId: user.id,
      sprintId: task.sprintId,
      props: { dayNumber: task.dayNumber, proofKind: task.proofKind, source: review.source },
    });

    if (review.source === 'checks') {
      await track('deliverable_verified', {
        userId: user.id,
        sprintId: task.sprintId,
        props: {
          dayNumber: task.dayNumber,
          proofKind: task.proofKind,
          checksRun: machine.results.length,
        },
      });
    }
  }

  await track('task_proof_reviewed', {
    userId: user.id,
    sprintId: task.sprintId,
    props: {
      dayNumber: task.dayNumber,
      verdict: review.verdict,
      consequence,
      source: review.source,
      checksRun: machine.results.length,
    },
  });

  return ok({
    verdict: review.verdict,
    consequence,
    note: review.note,
    source: review.source,
    // What was actually tested, so a rejection can be argued with facts.
    checks: machine.results.map((r) => ({ outcome: r.outcome, detail: r.detail })),
    resubmissionsLeft:
      consequence === 'resubmit' ? Math.max(0, task.resubmissionsLeft - 1) : task.resubmissionsLeft,
    maxResubmissions: MAX_RESUBMISSIONS,
  });
});

/** A bare URL pasted into the text field is still a URL. */
function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
