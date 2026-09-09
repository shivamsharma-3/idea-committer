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
import {
  bucketKey,
  bucketSkeleton,
  windowFor,
  type Range,
  type Window,
} from './range';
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
  try {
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
  } catch (err) {
    console.error('signInAdmin error:', err);
    return false;
  }
}

export async function signOutAdmin(): Promise<void> {
  try {
    (await cookies()).delete(ADMIN_COOKIE);
  } catch {}
}

export async function isAdmin(): Promise<boolean> {
  try {
    if (!env.adminToken) return false;
    const raw = (await cookies()).get(ADMIN_COOKIE)?.value;
    if (!raw) return false;
    return safeEqual(raw, adminCookieValue());
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
export type Metrics = {
  generatedAt: string;
  range: Range;
  acquisition: Awaited<ReturnType<typeof loadAcquisition>>;
  series: Awaited<ReturnType<typeof loadSeries>>;
  events: Awaited<ReturnType<typeof loadEvents>>;
  visitors: VisitorAnalytics;
  northStar: {
    completionRate: number | null;
    sprintsFinished: number;
    sprintsLaunched: number;
    shipped: number;
    outcomeRate: number | null;
    verifiedShare: number | null;
  };
  funnel: {
    ideasScored: number;
    scoresConverted: number;
    l1ToL2: number | null;
    usersTotal: number;
    sprintsCreated: number;
    setupCompletion: number | null;
  };
  engagement: {
    tasksTotal: number;
    tasksCompleted: number;
    tasksMissed: number;
    completionRate: number | null;
    skipsGranted: number;
    stuckDays: number;
    sprintsPaused: number;
    sprintsQuit: number;
    sprintsFailed: number;
    sprintsIncomplete: number;
  };
  quality: {
    proofApproved: number;
    proofRejected: number;
    approvalRate: number | null;
    flaggedPending: number;
    safetyOpen: number;
  };
  retention: {
    repeatSprinters: number;
    repeatRate: number | null;
    activeLast90Days: number;
    retention90: number | null;
  };
  intensity: Record<IntensityLevel, number>;
  smokeTest: {
    total: number;
    counts: { YES: number; MAYBE: number; NO: number };
    yesRate: number | null;
    correlation: number | null;
    decision: L3Decision;
  };
};

/** Only COMPLETED counts as finished in v2.1. INCOMPLETE is its own outcome. */
const FINISHED: SprintStatus[] = [SprintStatus.COMPLETED];

function rate(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return numerator / denominator;
}

export function getDefaultMetrics(range: Range = '7d'): Metrics {
  const now = new Date();
  return {
    generatedAt: now.toISOString(),
    range,
    acquisition: {
      views: 0,
      topSources: [],
      topPages: [],
      scored: 0,
      newUsers: 0,
      newSprints: 0,
      registered: 0,
      launched: 0,
      viewToScore: null,
      scoreToSignup: null,
      signupToLaunch: null,
    },
    series: {
      views: [],
      signups: [],
      sprints: [],
      deliverables: [],
      events: [],
      grain: 'day',
    },
    events: {
      total: 0,
      byName: [],
      stream: [],
    },
    northStar: {
      completionRate: null,
      sprintsFinished: 0,
      sprintsLaunched: 0,
      shipped: 0,
      outcomeRate: null,
      verifiedShare: null,
    },
    funnel: {
      ideasScored: 0,
      scoresConverted: 0,
      l1ToL2: null,
      usersTotal: 0,
      sprintsCreated: 0,
      setupCompletion: null,
    },
    engagement: {
      tasksTotal: 0,
      tasksCompleted: 0,
      tasksMissed: 0,
      completionRate: null,
      skipsGranted: 0,
      stuckDays: 0,
      sprintsPaused: 0,
      sprintsQuit: 0,
      sprintsFailed: 0,
      sprintsIncomplete: 0,
    },
    quality: {
      proofApproved: 0,
      proofRejected: 0,
      approvalRate: null,
      flaggedPending: 0,
      safetyOpen: 0,
    },
    retention: {
      repeatSprinters: 0,
      repeatRate: null,
      activeLast90Days: 0,
      retention90: null,
    },
    intensity: {
      PRIVATE: 0,
      COHORT: 0,
      ACCOUNTABLE: 0,
      PUBLIC: 0,
    },
    smokeTest: {
      total: 0,
      counts: { YES: 0, MAYBE: 0, NO: 0 },
      yesRate: null,
      correlation: null,
      decision: {
        verdict: 'NOT_ENOUGH_DATA',
        headline: 'Not enough responses yet',
        detail: '0 smoke-test responses.',
      },
    },
    visitors: {
      liveVisitors: 0,
      totalUniqueVisitors: 0,
      totalVisits: 0,
      locationBreakdown: [],
      deviceBreakdown: [],
      browserBreakdown: [],
      osBreakdown: [],
      cityBreakdown: [],
    },
  };
}

export async function computeMetrics(range: Range = '7d') {
  try {
    const [funnel, acquisition, series, events, visitors] = await Promise.all([
      loadFunnel(),
      loadAcquisition(range),
      loadSeries(range),
      loadEvents(range),
      loadVisitorAnalytics(range),
    ]);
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
      prisma.l1Score.count().catch(() => 0),
      prisma.l1Score.count({ where: { convertedToSprint: true } }).catch(() => 0),
      prisma.user.count().catch(() => 0),
      prisma.sprint.count().catch(() => 0),
      prisma.sprint.count({ where: { status: { not: SprintStatus.SETUP } } }).catch(() => 0),
      prisma.sprint.count({ where: { status: { in: FINISHED } } }).catch(() => 0),
      prisma.sprint.count({ where: { status: SprintStatus.PAUSED } }).catch(() => 0),
      prisma.sprint.count({ where: { status: SprintStatus.QUIT } }).catch(() => 0),
      prisma.sprint.count({ where: { status: SprintStatus.FAILED } }).catch(() => 0),
      prisma.sprint.count({ where: { status: SprintStatus.INCOMPLETE } }).catch(() => 0),
      prisma.executionTask.count({ where: { status: TaskStatus.COMPLETED } }).catch(() => 0),
      prisma.executionTask.count({ where: { status: TaskStatus.MISSED } }).catch(() => 0),
      prisma.executionTask.count({ where: { status: { not: TaskStatus.LOCKED } } }).catch(() => 0),
      prisma.skipRequest.count({ where: { decision: SkipDecision.APPROVED } }).catch(() => 0),
      prisma.stuckDay.count().catch(() => 0),
      prisma.smokeTestResponse.findMany({
        select: {
          answer: true,
          tasksCompleted: true,
          tasksMissed: true,
          finalStatus: true,
          intensityLevel: true,
          l1TotalScore: true,
        },
      }).catch(() => []),
      prisma.proofSubmission.groupBy({ by: ['verdict'], _count: { _all: true } }).catch(() => []),
      prisma.user.count({ where: { lastActiveAt: { gte: ninetyDaysAgo } } }).catch(() => 0),
      prisma.moderationFlag.count({ where: { state: ModerationState.PENDING } }).catch(() => 0),
      prisma.safetyIncident.count({ where: { resolvedAt: null } }).catch(() => 0),
    ]);

    // Repeat sprints: users with more than one launched sprint.
    const repeatRows = await prisma.sprint.groupBy({
      by: ['userId'],
      where: { status: { not: SprintStatus.SETUP } },
      _count: { _all: true },
    }).catch(() => []);
    const repeatSprinters = repeatRows.filter((r) => (r._count?._all ?? 0) > 1).length;

    // ---- Intensity split -----------------------------------------------------
    const intensityRows = await prisma.sprint.groupBy({
      by: ['intensityLevel'],
      where: { status: { not: SprintStatus.SETUP } },
      _count: { _all: true },
    }).catch(() => []);

    const extractCount = (c: unknown): number => {
      if (typeof c === 'number') return c;
      if (c && typeof c === 'object') {
        const val = (c as Record<string, unknown>)._all ?? (c as Record<string, unknown>).verdict ?? 0;
        if (typeof val === 'number') return val;
      }
      return 0;
    };

    const intensity = Object.fromEntries(
      Object.values(IntensityLevel).map((level) => [
        level,
        extractCount(intensityRows.find((r) => r.intensityLevel === level)?._count),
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

    const approved = extractCount(ratings.find((r) => r.verdict === ProofVerdict.APPROVED)?._count);
    const rejected = ratings
      .filter((r) => r.verdict && r.verdict !== ProofVerdict.APPROVED)
      .reduce((sum, r) => sum + extractCount(r._count), 0);

    return {
      generatedAt: now.toISOString(),
      range,
      acquisition,
      series,
      events,
      northStar: {
        completionRate: rate(sprintsFinished, sprintsLaunched),
        sprintsFinished,
        sprintsLaunched,
        shipped: funnel.shipped,
        outcomeRate: funnel.outcomeRate,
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
      visitors,
    };
  } catch (err) {
    console.error('Failed to compute metrics:', err);
    return getDefaultMetrics(range);
  }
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

// ---------------------------------------------------------------------------
// Who signed up, and where they got to
// ---------------------------------------------------------------------------

/**
 * People, with their sprint history.
 *
 * Deliberately counts and statuses, never check-in text. Running the beta does
 * not require reading what anybody wrote; moderation and the safety protocol
 * are the only paths that surface that, and they exist for a reason this does
 * not share.
 *
 * Lives here rather than inside its route because the admin page renders it
 * too. It was inline in `/api/admin/users`, and a second copy for the UI would
 * have been the third thing in this codebase to drift from its twin.
 */
export type PersonRow = {
  id: string;
  email: string;
  createdAt: string;
  lastActiveAt: string;
  bannedAt: string | null;
  timezone: string;
  location: string | null;   // e.g. "Mumbai, IN" or "IN" — from visitor sessions
  sprintCount: number;
  finished: number;
  /** The one that is running now, or the most recent. Null before any exist. */
  current: {
    id: string;
    status: SprintStatus;
    intensityLevel: string;
    currentDay: number;
    totalDuration: number;
    done: number;
    missed: number;
    startDate: string | null;
  } | null;
};

export async function loadPeople(
  opts: { take?: number; cursor?: string | null } = {},
): Promise<{ people: PersonRow[]; nextCursor: string | null }> {
  try {
    const take = Math.min(200, opts.take ?? 50);

    const users = await prisma.user.findMany({
      take,
      ...(opts.cursor ? { skip: 1, cursor: { id: opts.cursor } } : {}),
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        createdAt: true,
        lastActiveAt: true,
        bannedAt: true,
        timezone: true,
        sprints: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            tier: true,
            intensityLevel: true,
            startDate: true,
            completedAt: true,
            currentDay: true,
            totalDuration: true,
            consecutiveMisses: true,
            _count: { select: { tasks: true } },
          },
        },
      },
    });

    const sprintIds = users.flatMap((u) => u.sprints.map((s) => s.id));
    const taskCounts = sprintIds.length
      ? await prisma.executionTask.groupBy({
          by: ['sprintId', 'status'],
          where: { sprintId: { in: sprintIds } },
          _count: { _all: true },
        })
      : [];

    const tally = new Map<string, { done: number; missed: number }>();
    for (const row of taskCounts) {
      const entry = tally.get(row.sprintId) ?? { done: 0, missed: 0 };
      if (row.status === TaskStatus.COMPLETED || row.status === TaskStatus.OVERRIDDEN) {
        entry.done += row._count._all;
      } else if (row.status === TaskStatus.MISSED) {
        entry.missed += row._count._all;
      }
      tally.set(row.sprintId, entry);
    }

    const userIds = users.map((u) => u.id);

    // Grab the most recent non-Local visitor session per user for location.
    const locationRows = userIds.length
      ? await prisma.visitorSession.findMany({
          where: { userId: { in: userIds }, country: { not: 'Local' } },
          orderBy: { createdAt: 'desc' },
          select: { userId: true, country: true, city: true },
        })
      : [];

    // Keep only the freshest record per user.
    const locationByUser = new Map<string, { country: string; city: string | null }>();
    for (const row of locationRows) {
      if (row.userId && !locationByUser.has(row.userId)) {
        locationByUser.set(row.userId, { country: row.country, city: row.city ?? null });
      }
    }

    const people = users.map((user) => {
      const launched = user.sprints.filter((s) => s.status !== SprintStatus.SETUP);
      const current =
        user.sprints.find(
          (s) => s.status === SprintStatus.ACTIVE || s.status === SprintStatus.PAUSED,
        ) ??
        launched[0] ??
        null;

      const loc = locationByUser.get(user.id);
      const location = loc
        ? loc.city
          ? `${loc.city}, ${loc.country}`
          : loc.country
        : null;

      return {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt.toISOString(),
        lastActiveAt: user.lastActiveAt.toISOString(),
        bannedAt: user.bannedAt ? user.bannedAt.toISOString() : null,
        timezone: user.timezone,
        location,
        sprintCount: launched.length,
        finished: launched.filter((s) => s.completedAt !== null).length,
        current: current
          ? {
              id: current.id,
              status: current.status,
              intensityLevel: current.intensityLevel,
              currentDay: current.currentDay,
              totalDuration: current.totalDuration,
              done: tally.get(current.id)?.done ?? 0,
              missed: tally.get(current.id)?.missed ?? 0,
              startDate: current.startDate ? current.startDate.toISOString() : null,
            }
          : null,
      };
    });

    return {
      people,
      nextCursor: users.length === take ? (users[users.length - 1]?.id ?? null) : null,
    };
  } catch (err) {
    console.error('Failed to load people:', err);
    return { people: [], nextCursor: null };
  }
}

// ---------------------------------------------------------------------------
// Acquisition
// ---------------------------------------------------------------------------

/**
 * Traffic and what it turned into.
 *
 * The page-view half carries no identifier, so it cannot be joined to the
 * conversion half - these are two independent counts of the same funnel, not a
 * per-person trace. Which is the deliberate trade: it answers "did traffic
 * arrive and did it convert" without the product having to know who anybody is.
 *
 * "Views", not "visitors". Without an identifier there is no way to tell one
 * person reading four pages from four people reading one, and labelling it
 * visitors would be inventing a number.
 */
export async function loadAcquisition(range: Range = '7d') {
  try {
    const win = windowFor(range);
    const sinceDay = win.since ? win.since.toISOString().slice(0, 10) : undefined;

    const [visits, sessions, usersTotal, launched, newUsers, newSprints] = await Promise.all([
      prisma.pageVisit.findMany({
        where: sinceDay ? { day: { gte: sinceDay } } : {},
        select: { day: true, hour: true, path: true, source: true, count: true },
      }),
      // Distinct anonymous sessions that got as far as scoring an idea.
      prisma.l1Score.findMany({
        where: win.since ? { createdAt: { gte: win.since } } : {},
        distinct: ['sessionId'],
        select: { sessionId: true },
      }),
      // Stocks - true as of now, not filtered by the window. See lib/range.ts.
      prisma.user.count(),
      prisma.sprint.count({ where: { status: { not: SprintStatus.SETUP } } }),
      // Flows - what happened inside the window.
      prisma.user.count({ where: win.since ? { createdAt: { gte: win.since } } : {} }),
      prisma.sprint.count({
        where: {
          status: { not: SprintStatus.SETUP },
          ...(win.since ? { startDate: { gte: win.since } } : {}),
        },
      }),
    ]);

    const cutoff = win.since ? bucketKey(win.since, 'hour') : null;
    const rows =
      win.grain === 'hour' && cutoff
        ? visits.filter((v) => `${v.day}T${String(v.hour).padStart(2, '0')}` >= cutoff)
        : visits;

    const bySource = new Map<string, number>();
    const byPath = new Map<string, number>();
    for (const row of rows) {
      bySource.set(row.source, (bySource.get(row.source) ?? 0) + row.count);
      byPath.set(row.path, (byPath.get(row.path) ?? 0) + row.count);
    }

    const top = (map: Map<string, number>) =>
      [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, count]) => ({ name, count }));

    const views = rows.reduce((total, row) => total + row.count, 0);
    const scored = sessions.length;

    return {
      views,
      topSources: top(bySource),
      topPages: top(byPath),
      scored,
      newUsers,
      newSprints,
      registered: usersTotal,
      launched,
      viewToScore: views > 0 ? scored / views : null,
      scoreToSignup: scored > 0 ? newUsers / scored : null,
      signupToLaunch: newUsers > 0 ? newSprints / newUsers : null,
    };
  } catch (err) {
    console.error('Failed to load acquisition stats:', err);
    return {
      views: 0,
      topSources: [],
      topPages: [],
      scored: 0,
      newUsers: 0,
      newSprints: 0,
      registered: 0,
      launched: 0,
      viewToScore: null,
      scoreToSignup: null,
      signupToLaunch: null,
    };
  }
}

// ---------------------------------------------------------------------------
// Visitor Analytics
// ---------------------------------------------------------------------------

export type VisitorAnalytics = {
  liveVisitors: number;
  totalUniqueVisitors: number;
  totalVisits: number;
  locationBreakdown: { country: string; count: number; percentage: number }[];
  deviceBreakdown: { device: string; count: number; percentage: number }[];
  browserBreakdown: { browser: string; count: number; percentage: number }[];
  osBreakdown: { os: string; count: number; percentage: number }[];
  cityBreakdown: { city: string; count: number; percentage: number }[];
};

export async function loadVisitorAnalytics(range: Range = '7d'): Promise<VisitorAnalytics> {
  try {
    const win = windowFor(range);
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);

    const since = win.since;

    const [liveSessions, windowSessions] = await Promise.all([
      prisma.visitorSession.findMany({
        where: { lastSeenAt: { gte: fiveMinutesAgo } },
        select: { visitorId: true },
        distinct: ['visitorId'],
      }),
      prisma.visitorSession.findMany({
        where: since ? { createdAt: { gte: since } } : {},
        select: { visitorId: true, country: true, city: true, device: true, browser: true, os: true },
      }),
    ]);

    const liveVisitors = liveSessions.length;
    const totalVisits = windowSessions.length;

    // Unique visitors = distinct visitorIds from real (non-local) traffic only.
    // Local/dev sessions have country='Local' and would pollute the count with
    // every developer reload.
    const realSessions = windowSessions.filter((s) => s.country !== 'Local');
    const uniqueVisitorIds = new Set(realSessions.map((s) => s.visitorId));
    const totalUniqueVisitors = uniqueVisitorIds.size;

    const countries = new Map<string, number>();
    const cities = new Map<string, number>();
    const devices = new Map<string, number>();
    const browsers = new Map<string, number>();
    const oses = new Map<string, number>();

    for (const session of windowSessions) {
      const country = session.country || 'Local';
      countries.set(country, (countries.get(country) ?? 0) + 1);

      // City display: "Mumbai, IN" or just "IN"
      if (session.city && session.country && session.country !== 'Local') {
        const cityKey = `${session.city}, ${session.country}`;
        cities.set(cityKey, (cities.get(cityKey) ?? 0) + 1);
      }

      const device = session.device || 'Desktop';
      devices.set(device, (devices.get(device) ?? 0) + 1);

      const browser = session.browser || 'Other';
      browsers.set(browser, (browsers.get(browser) ?? 0) + 1);

      const os = session.os || 'Other';
      oses.set(os, (oses.get(os) ?? 0) + 1);
    }

    const buildBreakdown = (map: Map<string, number>) => {
      const denominator = totalVisits > 0 ? totalVisits : 1;
      return [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({
          name,
          count,
          percentage: Math.round((count / denominator) * 100),
        }));
    };

    return {
      liveVisitors,
      totalUniqueVisitors,
      totalVisits,
      locationBreakdown: buildBreakdown(countries).map((item) => ({
        country: item.name,
        count: item.count,
        percentage: item.percentage,
      })),
      deviceBreakdown: buildBreakdown(devices).map((item) => ({
        device: item.name,
        count: item.count,
        percentage: item.percentage,
      })),
      browserBreakdown: buildBreakdown(browsers).map((item) => ({
        browser: item.name,
        count: item.count,
        percentage: item.percentage,
      })),
      osBreakdown: buildBreakdown(oses).map((item) => ({
        os: item.name,
        count: item.count,
        percentage: item.percentage,
      })),
      cityBreakdown: buildBreakdown(cities).map((item) => ({
        city: item.name,
        count: item.count,
        percentage: item.percentage,
      })),
    };
  } catch (err) {
    console.error('Failed to load visitor analytics:', err);
    return {
      liveVisitors: 0,
      totalUniqueVisitors: 0,
      totalVisits: 0,
      locationBreakdown: [],
      deviceBreakdown: [],
      browserBreakdown: [],
      osBreakdown: [],
      cityBreakdown: [],
    };
  }
}

// ---------------------------------------------------------------------------
// Everything the product records
// ---------------------------------------------------------------------------

/**
 * The whole event log, which has been written since the product shipped and
 * read by nothing.
 *
 * Forty-four event types carry a timestamp, the user, the sprint and a props
 * blob, and until now the only way to see any of it was to query the database
 * by hand. Counting them by name is what turns "is anything happening" into a
 * question the page can answer; the stream underneath is what turns it into
 * "what, exactly".
 */
export type EventRow = {
  id: string;
  name: string;
  createdAt: string;
  userId: string | null;
  sprintId: string | null;
  props: unknown;
};

export async function loadEvents(range: Range = '7d') {
  try {
    const win = windowFor(range);
    const where = win.since ? { createdAt: { gte: win.since } } : {};

    const [counts, stream, total] = await Promise.all([
      prisma.analyticsEvent.groupBy({
        by: ['name'],
        where,
        _count: { _all: true },
        orderBy: { _count: { name: 'desc' } },
      }),
      prisma.analyticsEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 60,
        select: {
          id: true,
          name: true,
          createdAt: true,
          userId: true,
          sprintId: true,
          props: true,
        },
      }),
      prisma.analyticsEvent.count({ where }),
    ]);

    return {
      total,
      byName: counts.map((row) => ({ name: row.name, count: row._count._all })),
      stream: stream.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
      })) as EventRow[],
    };
  } catch (err) {
    console.error('Failed to load events:', err);
    return {
      total: 0,
      byName: [],
      stream: [],
    };
  }
}

// ---------------------------------------------------------------------------
// Daily series
// ---------------------------------------------------------------------------

export type Series = { bucket: string; value: number }[];

/**
 * Real counts per bucket, across the selected window.
 *
 * Every one of these is derived from a timestamp the product already writes -
 * PageVisit, User.createdAt, Sprint.startDate, ExecutionTask.completedAt.
 * Nothing is smoothed, projected or inferred: a flat line means a flat window,
 * and a dashboard that drew something more interesting than that would be
 * lying to the only person who reads it.
 */
export async function loadSeries(range: Range = '7d'): Promise<{
  views: Series;
  signups: Series;
  sprints: Series;
  deliverables: Series;
  events: Series;
  grain: Window['grain'];
}> {
  const win = windowFor(range);
  const since = win.since ?? new Date(0);
  const sinceDay = since.toISOString().slice(0, 10);

  const [visits, users, sprints, tasks, events] = await Promise.all([
    prisma.pageVisit.findMany({
      where: { day: { gte: sinceDay } },
      select: { day: true, hour: true, count: true },
    }),
    prisma.user.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
    }),
    prisma.sprint.findMany({
      where: { startDate: { gte: since }, status: { not: SprintStatus.SETUP } },
      select: { startDate: true },
    }),
    prisma.executionTask.findMany({
      where: { completedAt: { gte: since } },
      select: { completedAt: true },
    }),
    prisma.analyticsEvent.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
    }),
  ]);

  // Every bucket in the window, including the empty ones. A series that
  // silently omits its zeroes draws a rising line out of a quiet week.
  const skeleton = bucketSkeleton(win);

  const build = (counts: Map<string, number>): Series =>
    skeleton.map((bucket) => ({ bucket, value: counts.get(bucket) ?? 0 }));

  const bucket = (dates: (Date | null)[]): Map<string, number> => {
    const map = new Map<string, number>();
    for (const date of dates) {
      if (!date) continue;
      const key = bucketKey(date, win.grain);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  };

  const viewCounts = new Map<string, number>();
  for (const visit of visits) {
    const key =
      win.grain === 'hour'
        ? `${visit.day}T${String(visit.hour).padStart(2, '0')}`
        : visit.day;
    viewCounts.set(key, (viewCounts.get(key) ?? 0) + visit.count);
  }

  return {
    views: build(viewCounts),
    signups: build(bucket(users.map((u) => u.createdAt))),
    sprints: build(bucket(sprints.map((s) => s.startDate))),
    deliverables: build(bucket(tasks.map((t) => t.completedAt))),
    events: build(bucket(events.map((e) => e.createdAt))),
    grain: win.grain,
  };
}
