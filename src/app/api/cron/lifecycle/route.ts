import { recordedProgress } from '@/lib/accountability';
import { saveWallEntry, wallReview } from '@/lib/wall';
import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { sweepSprint } from '@/lib/sprint';
import { canRemind } from '@/lib/reminders';
import { isQuietHours } from '@/lib/time';
import { sprintTime } from '@/lib/task-display';
import { MAX_PAUSE_DAYS, REVIEW_WINDOW_HOURS } from '@/lib/phases';
import { resumeSprint } from '@/lib/pause';
import { sendEmail } from '@/lib/email/client';
import { reviewOpenedEmail, sprintCompletedEmail, sprintFailedEmail } from '@/lib/email/templates';
import { progressOf, shouldPublish, SILENT_EXIT_REASON } from '@/lib/dormancy';
import { ProofKind, ProofStatus, TaskStatus } from '@prisma/client';
import { track } from '@/lib/analytics';
import { pruneRateLimits } from '@/lib/ratelimit';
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

  // An unresolved Wall report applies only to the entry version that was reported.
  const overdue = await prisma.report.findMany({
    where: { subjectType: 'public_sprint', resolvedAt: null, autoTakedownAt: { lte: now } },
    select: { id: true, subjectId: true, createdAt: true },
    take: 100,
  });
  for (const report of overdue) {
    await prisma.$transaction(async (tx) => {
      const claim = await tx.report.updateMany({
        where: { id: report.id, resolvedAt: null },
        data: { resolvedAt: now },
      });
      if (claim.count)
        await tx.wallOfQuitters.updateMany({
          where: {
            sprintId: report.subjectId,
            undoneAt: null,
            createdAt: { lte: report.createdAt },
          },
          data: { isVisible: false, moderation: 'REMOVED', helpWanted: false },
        });
    });
  }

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
    where: {
      status: SprintStatus.ACTIVE,
      user: { bannedAt: null },
      currentDay: 0,
      plan: { isNot: null },
    },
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
    where: {
      user: { bannedAt: null },
      status: SprintStatus.ACTIVE,
      currentDay: { gt: 0 },
      plan: { isNot: null },
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          dailyOptOut: true,
          marketingOptOut: true,
          recoveryOptOut: true,
          remindersMutedUntil: true,
        },
      },
    },
  });

  const counts = { unlocked: 0, missed: 0, review: 0, failed: 0, completed: 0, errors: 0 };

  for (const sprint of sprints) {
    try {
      const before = sprint.reviewOpenedAt;
      const result = await sweepSprint(sprint, now);

      counts.unlocked += result.unlocked;
      counts.missed += result.missed;

      if (result.outcome === 'review') counts.review += 1;
      // Retry open reviews after quiet hours or a provider failure.
      if (
        (result.outcome === 'review' || (result.outcome === 'running' && before)) &&
        canRemind(sprint.user, 'recovery', now) &&
        !isQuietHours(now, sprint.timezone)
      ) {
        const fresh = await prisma.sprint.findUniqueOrThrow({
          where: { id: sprint.id },
          select: { reviewOpenedAt: true, consecutiveMisses: true, status: true },
        });
        const opened = fresh.reviewOpenedAt;
        if (opened && fresh.status === 'ACTIVE' && fresh.consecutiveMisses > 0) {
          const end = new Date(opened.getTime() + REVIEW_WINDOW_HOURS * 3_600_000);
          if (end > now) {
            const delivery = await sendEmail({
              to: sprint.user.email,
              content: reviewOpenedEmail({
                missedDays: fresh.consecutiveMisses,
                deadline: sprintTime(end, sprint.timezone),
                webUrl: `${env.appUrl}/dashboard#review`,
                userId: sprint.user.id,
              }),
              kind: 'sprint_review',
              idempotencyKey: `review:${sprint.id}:${opened.toISOString()}`,
              userId: sprint.user.id,
              sprintId: sprint.id,
              scheduledFor: opened,
              unsubscribeScope: 'recovery',
              quietHoursTimezone: sprint.timezone,
            });
            if (delivery.status === 'failed') counts.errors++;
          }
        }
      }

      if (result.outcome === 'failed' || result.outcome === 'completed') {
        const tasks = await prisma.executionTask.findMany({
          where: { sprintId: sprint.id },
          select: { status: true },
        });
        const progress = recordedProgress(tasks);
        const skipped = progress.skipped;

        const finished = await prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
        const didComplete = finished.status === SprintStatus.COMPLETED;

        if (result.outcome === 'failed') counts.failed += 1;
        else counts.completed += 1;

        /*
         * A public sprint that was abandoned leaves the same record whether it
         * was abandoned by quitting or by vanishing.
         *
         * The wall entry used to be written only by the quit route, so the
         * honest exit produced a public record and silence produced nothing.
         * That made vanishing strictly the cheaper way out of a Public sprint
         * and turned the mode into a promise the product only kept against the
         * people who kept their word.
         *
         * This is not a new penalty - it is the consequence they read and
         * chose before day one, finally applied to the way people actually
         * leave. It is written at the end rather than during the silence,
         * because until the sprint is over they have not abandoned anything.
         */
        if (!didComplete && shouldPublish(finished)) {
          const reached = await progressOf(sprint.id);
          const displayName = sprint.user.displayName?.trim() || 'Anonymous';
          const idea = sprint.ideaText ?? sprint.commitment.slice(0, 120);
          const moderation = await wallReview(displayName, idea, SILENT_EXIT_REASON);
          const entry = {
            displayName,
            idea,
            moderation,
            quitDay: finished.currentDay,
            totalDays: reached.total,
            quitReason: SILENT_EXIT_REASON,
            quitCount: sprint.quitCount,
            isVisible: true,
            helpWanted: false,
            blockerTag: null,
          };
          await prisma.$transaction((tx) =>
            saveWallEntry(tx, { ...entry, userId: sprint.user.id, sprintId: sprint.id }),
          );
        }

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

  // Recovery replaces the daily task in the check-in job. Only reviews run here.
  // ---- 6. Housekeeping ----------------------------------------------------
  const prunedLinks = await pruneMagicLinks();
  await pruneRateLimits();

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
