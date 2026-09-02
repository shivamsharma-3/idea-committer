import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { sweepSprint, summarise } from '@/lib/sprint';
import { MAX_PAUSE_DAYS, REVIEW_WINDOW_HOURS } from '@/lib/phases';
import { resumeSprint } from '@/lib/pause';
import { sendEmail } from '@/lib/email/client';
import {
  reviewOpenedEmail,
  sprintCompletedEmail,
  sprintFailedEmail,
} from '@/lib/email/templates';
import { ProofKind, ProofStatus, TaskStatus } from '@prisma/client';
import { track } from '@/lib/analytics';
import { pruneMagicLinks } from '@/lib/auth';
import { expandPlanChunk, type ExpandResult } from '@/lib/plan-runner';
import { reportError } from '@/lib/observability';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * The sweeper. Runs hourly and is the only thing in the product that moves a
 * sprint forward without the user doing anything.
 *
 * It does six jobs, in order:
 *
 *  1. Closes expired suspicion clocks. A proof flagged suspicious gets an hour
 *     to be clarified; after that the day is missed like any other.
 *  2. Finishes one stranded plan, for anyone who closed the tab mid-generation.
 *  3. Resumes pauses that have hit their two-week ceiling.
 *  4. Sweeps every live sprint - unlocking days that have come due, marking
 *     days that went by, advancing phase, and deciding review/fail/complete.
 *  5. Emails on state changes, because a sprint that quietly fails while you
 *     were away is the single most avoidable way to lose someone.
 *  6. Housekeeping: expired magic links.
 *
 * Everything here is idempotent. Running it twice in an hour is a no-op the
 * second time, which is the only safe assumption about external schedulers.
 */
export const GET = handler(async (req) => {
  if (!checkBearer(req.headers.get('authorization'), env.cronSecret)) {
    return fail(401, 'unauthorized', 'Bad cron secret.');
  }

  const now = new Date();

  // ---- 1. Suspicion clocks that ran out -----------------------------------
  const expiredSuspicion = await prisma.executionTask.updateMany({
    where: {
      status: TaskStatus.IN_PROGRESS,
      suspicionDeadline: { not: null, lte: now },
      completedAt: null,
    },
    data: { status: TaskStatus.MISSED, missedAt: now, suspicionDeadline: null },
  });

  // ---- 2. Rescue half-written plans ---------------------------------------
  // Expansion is normally driven by the page that started it. If that tab was
  // closed the plan would sit half-written forever, so it is finished here
  // instead. One per pass: each is minutes of model calls, and the sweep has
  // the same 300s ceiling as everything else.
  const stranded = await prisma.sprint.findFirst({
    where: { status: SprintStatus.ACTIVE, currentDay: 0, plan: { isNot: null } },
    orderBy: { updatedAt: 'asc' },
    include: { plan: true, user: { select: { id: true } } },
  });

  let rescued: ExpandResult | null = null;
  if (stranded?.plan) {
    try {
      rescued = await expandPlanChunk(stranded, stranded.plan, { userId: stranded.user.id });
    } catch (error) {
      reportError(error, { scope: 'cron.lifecycle.plan', tags: { sprintId: stranded.id } });
    }
  }

  // ---- 3. Auto-resume pauses that hit the ceiling --------------------------
  // A paused sprint is swept by nothing and mailed nothing, so without this it
  // would sit untouched forever. The cap is what makes pausing safe to offer.
  const paused = await prisma.sprint.findMany({
    where: { status: SprintStatus.PAUSED },
    select: { id: true, userId: true },
  });

  let autoResumed = 0;
  for (const candidate of paused) {
    const event = await prisma.analyticsEvent.findFirst({
      where: { sprintId: candidate.id, name: 'sprint_paused' },
      orderBy: { createdAt: 'desc' },
    });
    // No pause event means the sprint was paused by the safety protocol, which
    // is not on a clock and is never resumed automatically.
    if (!event) continue;
    if (now.getTime() - event.createdAt.getTime() < MAX_PAUSE_DAYS * 86_400_000) continue;

    try {
      if (await resumeSprint(candidate.id, candidate.userId, true)) autoResumed += 1;
    } catch (error) {
      reportError(error, { scope: 'cron.lifecycle.resume', tags: { sprintId: candidate.id } });
    }
  }

  // ---- 4. Sweep -----------------------------------------------------------
  const sprints = await prisma.sprint.findMany({
    // currentDay > 0 means the plan is fully written. A sprint whose plan is
    // still expanding has no day 1 to send or sweep.
    where: { status: SprintStatus.ACTIVE, currentDay: { gt: 0 }, plan: { isNot: null } },
    include: { user: { select: { id: true, email: true } } },
  });

  const counts = { unlocked: 0, missed: 0, review: 0, failed: 0, completed: 0, errors: 0 };

  for (const sprint of sprints) {
    try {
      const before = sprint.reviewOpenedAt;
      const result = await sweepSprint(sprint, now);

      counts.unlocked += result.unlocked;
      counts.missed += result.missed;

      if (result.outcome === 'review' && !before) {
        counts.review += 1;
        await sendEmail({
          to: sprint.user.email,
          content: reviewOpenedEmail({
            missedDays: sprint.consecutiveMisses + result.missed,
            hoursToRespond: REVIEW_WINDOW_HOURS,
            webUrl: `${env.appUrl}/dashboard`,
            userId: sprint.user.id,
          }),
          kind: 'sprint_review',
          idempotencyKey: `review:${sprint.id}:${now.toISOString().slice(0, 10)}`,
          userId: sprint.user.id,
          sprintId: sprint.id,
          transactional: true,
        });
      }

      if (result.outcome === 'failed' || result.outcome === 'completed') {
        const tasks = await prisma.executionTask.findMany({
          where: { sprintId: sprint.id },
          select: { status: true },
        });
        const progress = summarise(tasks);
        const skipped = tasks.filter((t) => t.status === TaskStatus.OVERRIDDEN).length;

        const finished = await prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
        const didComplete = finished.status === SprintStatus.COMPLETED;

        if (result.outcome === 'failed') counts.failed += 1;
        else counts.completed += 1;

        // Point at the summary, not the dashboard. "Open my summary" used to
        // land on "No sprint running", because a finished sprint is no longer
        // in the set the dashboard reads.
        const summaryUrl = `${env.appUrl}/sprint/summary/${sprint.id}`;

        await sendEmail({
          to: sprint.user.email,
          content: didComplete
            ? sprintCompletedEmail({
                commitment: sprint.commitment,
                completed: progress.completed,
                total: progress.total,
                skipped,
                webUrl: summaryUrl,
                userId: sprint.user.id,
              })
            : sprintFailedEmail({
                completed: progress.completed,
                total: progress.total,
                webUrl: summaryUrl,
                userId: sprint.user.id,
              }),
          kind: didComplete ? 'sprint_completed' : 'sprint_failed',
          idempotencyKey: `end:${sprint.id}`,
          userId: sprint.user.id,
          sprintId: sprint.id,
          transactional: true,
        });

        // Completions are the other half of the library's honesty: without
        // this the grid only ever accumulates quits.
        if (didComplete && sprint.ideaLibraryId) {
          await prisma.ideaLibrary.update({
            where: { id: sprint.ideaLibraryId },
            data: { completeCount: { increment: 1 } },
          });
        }

        await track(didComplete ? 'sprint_completed' : 'sprint_failed', {
          userId: sprint.user.id,
          sprintId: sprint.id,
          props: { completed: progress.completed, total: progress.total, skipped },
        });

        /*
         * The last of the six, and the only one that is about the world rather
         * than about the product.
         *
         * A finished sprint is not the same as a thing that exists. Somebody
         * can complete every day writing documents and end with nothing anyone
         * else can open. So this fires only when the sprint finished AND left
         * behind at least one live URL or repository - which is the honest
         * reading of "ideas in, things that exist out", and the denominator
         * the whole product should be judged on.
         */
        if (didComplete) {
          const shipped = await prisma.executionTask.count({
            where: {
              sprintId: sprint.id,
              proofStatus: ProofStatus.APPROVED,
              proofKind: { in: [ProofKind.URL, ProofKind.REPO, ProofKind.VIDEO] },
              OR: [{ proofStorageUrl: { not: null } }, { proofContent: { contains: 'http' } }],
            },
          });

          if (shipped > 0) {
            await track('outcome_achieved', {
              userId: sprint.user.id,
              sprintId: sprint.id,
              props: { artefacts: shipped, totalDays: progress.total },
            });
          }
        }
      }
    } catch (error) {
      reportError(error, { scope: 'cron.lifecycle', tags: { sprintId: sprint.id } });
      counts.errors += 1;
    }
  }

  // ---- 5. Housekeeping ----------------------------------------------------
  const prunedLinks = await pruneMagicLinks();

  const summary = {
    live: sprints.length,
    suspicionExpired: expiredSuspicion.count,
    autoResumed,
    planRescue: rescued ? `${rescued.done}/${rescued.total}` : null,
    prunedLinks,
    ...counts,
  };

  await prisma.analyticsEvent.create({
    data: { name: 'checkin_missed', props: { run: 'lifecycle', ...summary } },
  });

  return ok(summary);
});
