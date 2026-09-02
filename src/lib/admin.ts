import { cookies } from 'next/headers';
import {
  SprintStatus,
  IntensityLevel,
  SmokeTestAnswer,
  ModerationState,
  TaskStatus,
  SkipDecision,
  ProofVerdict,
} from '@prisma/client';
import { prisma } from './prisma';
import { loadFunnel } from './stats';
import { env } from './env';
import { hmac, safeEqual } from './crypto';

/**
 * Admin access is a single shared secret held by the founders, not a role
 * system. There are two of them and no support team; a users table with
 * permissions would be theatre. Revoking is rotating ADMIN_TOKEN.
 */

const ADMIN_COOKIE = 'ic_admin';

function adminCookieValue(): string {
  return hmac(`admin:${env.adminToken}`);
}

export async function signInAdmin(token: string): Promise<boolean> {
  if (!env.adminToken || !token) return false;
  if (!safeEqual(hmac(token), hmac(env.adminToken))) return false;

  (await cookies()).set(ADMIN_COOKIE, adminCookieValue(), {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: 12 * 3600,
  });
  return true;
}

export async function signOutAdmin(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function isAdmin(): Promise<boolean> {
  if (!env.adminToken) return false;
  const raw = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!raw) return false;
  return safeEqual(raw, adminCookieValue());
}

// ---------------------------------------------------------------------------
// PART 10 metrics
// ---------------------------------------------------------------------------

export type Metrics = Awaited<ReturnType<typeof computeMetrics>>;

/** Only COMPLETED counts as finished in v2.1. INCOMPLETE is its own outcome. */
const FINISHED: SprintStatus[] = [SprintStatus.COMPLETED];

function rate(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return numerator / denominator;
}

export async function computeMetrics() {
  const funnel = await loadFunnel();
  const now = new Date();
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000);

  const [
    ideasScored,
    scoresConverted,
    usersTotal,
    sprintsCreated,
    sprintsLaunched,
    sprintsFinished,
    sprintsPaused,
    sprintsQuit,
    sprintsFailed,
    sprintsIncomplete,
    tasksCompleted,
    tasksMissed,
    tasksTotal,
    skipsGranted,
    stuckDays,
    smokeTests,
    ratings,
    activeRecently,
    flaggedPending,
    safetyOpen,
  ] = await Promise.all([
    prisma.l1Score.count(),
    prisma.l1Score.count({ where: { convertedToSprint: true } }),
    prisma.user.count(),
    prisma.sprint.count(),
    prisma.sprint.count({ where: { status: { not: SprintStatus.SETUP } } }),
    prisma.sprint.count({ where: { status: { in: FINISHED } } }),
    prisma.sprint.count({ where: { status: SprintStatus.PAUSED } }),
    prisma.sprint.count({ where: { status: SprintStatus.QUIT } }),
    prisma.sprint.count({ where: { status: SprintStatus.FAILED } }),
    prisma.sprint.count({ where: { status: SprintStatus.INCOMPLETE } }),
    prisma.executionTask.count({ where: { status: TaskStatus.COMPLETED } }),
    prisma.executionTask.count({ where: { status: TaskStatus.MISSED } }),
    prisma.executionTask.count({ where: { status: { not: TaskStatus.LOCKED } } }),
    prisma.skipRequest.count({ where: { decision: SkipDecision.APPROVED } }),
    prisma.stuckDay.count(),
    prisma.smokeTestResponse.findMany({
      select: {
        answer: true,
        tasksCompleted: true,
        tasksMissed: true,
        finalStatus: true,
        intensityLevel: true,
        l1TotalScore: true,
      },
    }),
    prisma.proofSubmission.groupBy({ by: ['verdict'], _count: true }),
    prisma.user.count({ where: { lastActiveAt: { gte: ninetyDaysAgo } } }),
    prisma.moderationFlag.count({ where: { state: ModerationState.PENDING } }),
    prisma.safetyIncident.count({ where: { resolvedAt: null } }),
  ]);

  // Repeat sprints: users with more than one launched sprint.
  const repeatRows = await prisma.sprint.groupBy({
    by: ['userId'],
    where: { status: { not: SprintStatus.SETUP } },
    _count: { _all: true },
  });
  const repeatSprinters = repeatRows.filter((r) => r._count._all > 1).length;

  // ---- Intensity split -----------------------------------------------------
  const intensityRows = await prisma.sprint.groupBy({
    by: ['intensityLevel'],
    where: { status: { not: SprintStatus.SETUP } },
    _count: true,
  });
  const intensity = Object.fromEntries(
    Object.values(IntensityLevel).map((level) => [
      level,
      intensityRows.find((r) => r.intensityLevel === level)?._count ?? 0,
    ]),
  ) as Record<IntensityLevel, number>;

  // ---- Smoke test ----------------------------------------------------------
  const smokeCounts = {
    YES: smokeTests.filter((s) => s.answer === SmokeTestAnswer.YES).length,
    MAYBE: smokeTests.filter((s) => s.answer === SmokeTestAnswer.MAYBE).length,
    NO: smokeTests.filter((s) => s.answer === SmokeTestAnswer.NO).length,
  };
  const smokeTotal = smokeTests.length;
  const yesRate = rate(smokeCounts.YES, smokeTotal);

  /**
   * The correlation the spec actually asks for: does saying "yes" track with
   * having behaved like someone who finishes? Point-biserial between
   * answer=YES and that sprint's check-in response rate.
   */
  const pairs = smokeTests.map((s) => {
    const total = s.tasksCompleted + s.tasksMissed;
    return {
      yes: s.answer === SmokeTestAnswer.YES ? 1 : 0,
      responseRate: total > 0 ? s.tasksCompleted / total : 0,
    };
  });
  const correlation = pearson(
    pairs.map((p) => p.yes),
    pairs.map((p) => p.responseRate),
  );

  const decision = decideL3({ yesRate, correlation, sampleSize: smokeTotal });

  const approved = ratings.find((r) => r.verdict === ProofVerdict.APPROVED)?._count ?? 0;
  const rejected = ratings
    .filter((r) => r.verdict && r.verdict !== ProofVerdict.APPROVED)
    .reduce((sum, r) => sum + r._count, 0);

  return {
    generatedAt: now,
    northStar: {
      /*
       * Launched sprints that were actually COMPLETED - not "reached a
       * completion state", which is what the comment here used to say and
       * would have quietly counted quits as a success had FINISHED ever
       * grown a second member.
       */
      completionRate: rate(sprintsFinished, sprintsLaunched),
      sprintsFinished,
      sprintsLaunched,
      /*
       * The number behind the number. A completed sprint is not the same as a
       * thing that exists: somebody can finish every day and end with nothing
       * a stranger could open. This is ideas in, things that exist out, and it
       * is the only ratio worth optimising.
       */
      shipped: funnel.shipped,
      outcomeRate: funnel.outcomeRate,
      /* How much proof a program settled without a model being asked. */
      verifiedShare: funnel.verifiedShare,
    },
    funnel: {
      ideasScored,
      scoresConverted,
      l1ToL2: rate(scoresConverted, ideasScored),
      usersTotal,
      sprintsCreated,
      setupCompletion: rate(sprintsLaunched, sprintsCreated),
    },
    engagement: {
      tasksTotal,
      tasksCompleted,
      tasksMissed,
      completionRate: rate(tasksCompleted, tasksCompleted + tasksMissed),
      skipsGranted,
      stuckDays,
      sprintsPaused,
      sprintsQuit,
      sprintsFailed,
      sprintsIncomplete,
    },
    quality: {
      proofApproved: approved,
      proofRejected: rejected,
      approvalRate: rate(approved, approved + rejected),
      flaggedPending,
      safetyOpen,
    },
    retention: {
      repeatSprinters,
      repeatRate: rate(repeatSprinters, usersTotal),
      activeLast90Days: activeRecently,
      retention90: rate(activeRecently, usersTotal),
    },
    intensity,
    smokeTest: {
      total: smokeTotal,
      counts: smokeCounts,
      yesRate,
      correlation,
      decision,
    },
  };
}

/**
 * TICKET-055. The gate is written down so nobody gets to reinterpret it at
 * 1am with a launch date approaching.
 */
export type L3Decision = {
  verdict: 'BUILD_L3' | 'DO_NOT_BUILD' | 'RUN_ANOTHER_COHORT' | 'NOT_ENOUGH_DATA';
  headline: string;
  detail: string;
};

const MIN_SAMPLE = 20;
const CORRELATION_FLOOR = 0.2;

export function decideL3(input: {
  yesRate: number | null;
  correlation: number | null;
  sampleSize: number;
}): L3Decision {
  const { yesRate, correlation, sampleSize } = input;

  if (yesRate === null || sampleSize < MIN_SAMPLE) {
    return {
      verdict: 'NOT_ENOUGH_DATA',
      headline: 'Not enough responses yet',
      detail: `${sampleSize} of a minimum ${MIN_SAMPLE} smoke-test responses. A rate computed on fewer than that is noise, whatever it says.`,
    };
  }

  const pct = Math.round(yesRate * 100);

  if (yesRate < 0.25) {
    return {
      verdict: 'DO_NOT_BUILD',
      headline: 'Do not build L3',
      detail: `${pct}% said yes, under the 25% floor. The spec's own instruction is to stop here: L2 is the product. Consider a freemium tier instead.`,
    };
  }

  if (yesRate <= 0.4) {
    return {
      verdict: 'RUN_ANOTHER_COHORT',
      headline: 'Run one more cohort',
      detail: `${pct}% said yes, inside the 25-40% band where the answer is genuinely unclear. Run another cycle before committing six weeks of build.`,
    };
  }

  if (correlation === null || correlation < CORRELATION_FLOOR) {
    return {
      verdict: 'RUN_ANOTHER_COHORT',
      headline: 'Interest is high, but it is not the finishers saying it',
      detail: `${pct}% said yes, but willingness to pay correlates only ${(correlation ?? 0).toFixed(2)} with actual check-in behaviour. Both conditions have to hold. The people volunteering money are not the ones who showed up.`,
    };
  }

  return {
    verdict: 'BUILD_L3',
    headline: 'Build L3',
    detail: `${pct}% said yes and it correlates ${correlation.toFixed(2)} with real check-in behaviour. Both gate conditions are met. Phase 6 is unblocked.`,
  };
}

/** Plain Pearson r. Returns null when either series has no variance. */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3 || ys.length !== n) return null;

  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let devX = 0;
  let devY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    num += dx * dy;
    devX += dx * dx;
    devY += dy * dy;
  }

  const denom = Math.sqrt(devX * devY);
  if (denom === 0) return null;
  return num / denom;
}
