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
import { visibleAccount } from './admin-people';
import { prisma } from './prisma';
import { loadFunnel } from './stats';
import { bucketKey, bucketSkeleton, windowFor, type Range, type Window } from './range';
import { env } from './env';
import { hmac, safeEqual, signPayload, verifyPayload } from './crypto';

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

    (await cookies()).set(
      ADMIN_COOKIE,
      signPayload({ admin: adminCookieValue(), exp: Date.now() + 12 * 3600_000 }),
      {
        httpOnly: true,
        secure: env.isProd,
        sameSite: 'strict',
        path: '/',
        maxAge: 12 * 3600,
      },
    );
    return true;
  } catch (err) {
    console.error('Admin sign-in unavailable');
    return false;
  }
}

export async function signOutAdmin(): Promise<void> {
  try {
    (await cookies()).delete(ADMIN_COOKIE);
  } catch {
    throw new Error('Could not close admin session');
  }
}

export async function isAdmin(): Promise<boolean> {
  try {
    if (!env.adminToken) return false;
    const raw = (await cookies()).get(ADMIN_COOKIE)?.value;
    if (!raw) return false;
    const session = verifyPayload<{ admin?: string; exp: number }>(raw);
    return (
      !!session?.admin && session.exp > Date.now() && safeEqual(session.admin, adminCookieValue())
    );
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
  operations: Awaited<ReturnType<typeof loadOperations>>;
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

const accounts = visibleAccount;

export async function loadOperations(range: Range, now = new Date()) {
  const win = windowFor(range, now);
  const createdAt = { gte: win.since ?? new Date(0), lte: now };
  const [
    active,
    reviews,
    reports,
    campaigns,
    prospects,
    messages,
    activated,
    firstProof,
    earlyReturn,
    proofs,
  ] = await Promise.all([
    prisma.sprint.count({ where: { status: 'ACTIVE', user: accounts } }),
    prisma.sprint.count({
      where: { status: 'ACTIVE', user: accounts, reviewOpenedAt: { not: null } },
    }),
    prisma.report.count({ where: { resolvedAt: null } }),
    prisma.campaign.count({ where: { createdAt } }),
    prisma.prospect.count({ where: { contactedAt: createdAt } }),
    prisma.emailEvent.findMany({
      where: {
        createdAt,
        kind: { in: ['daily_task', 'recovery_task', 'final_checkin', 'sprint_review'] },
      },
      select: { sentAt: true, error: true, providerId: true },
    }),
    prisma.user.count({
      where: { ...accounts, createdAt, sprints: { some: { status: { not: 'SETUP' } } } },
    }),
    prisma.user.count({
      where: {
        ...accounts,
        createdAt,
        sprints: { some: { status: { not: 'SETUP' }, tasks: { some: { status: 'COMPLETED' } } } },
      },
    }),
    prisma.user.count({
      where: {
        ...accounts,
        createdAt,
        sprints: {
          some: {
            status: { not: 'SETUP' },
            AND: [1, 2].map((dayNumber) => ({
              tasks: { some: { dayNumber, status: 'COMPLETED' } },
            })),
          },
        },
      },
    }),
    prisma.executionTask.count({ where: { status: 'COMPLETED', completedAt: createdAt } }),
  ]);
  return {
    active,
    reviews,
    reports,
    campaigns,
    prospects,
    activated,
    firstProof: firstProof ?? 0,
    dayTwo: earlyReturn ?? 0,
    proofs,
    mail: {
      sent: messages.filter((m) => m.sentAt && m.providerId !== 'dev-console').length,
      simulated: messages.filter((m) => m.sentAt && m.providerId === 'dev-console').length,
      failed: messages.filter((m) => !m.sentAt && m.error).length,
      pending: messages.filter((m) => !m.sentAt && !m.error).length,
    },
  };
}

export async function computeMetrics(range: Range = '7d'): Promise<Metrics> {
  const now = new Date();
  const [base, events, visitors] = await Promise.all([
    loadBaseMetrics(range, now),
    loadEvents(range, now),
    loadVisitorAnalytics(range, now),
  ]);
  return { ...base, events, visitors };
}

type BaseMetrics = Omit<Metrics, 'events' | 'visitors'>;
export type Overview = BaseMetrics & { eventCount: number };

// Keep the individual event records and visitor breakdown off the overview.
export async function loadOverview(range: Range): Promise<Overview> {
  const now = new Date();
  const [base, eventCount] = await Promise.all([
    loadBaseMetrics(range, now),
    prisma.analyticsEvent.count({
      where: { createdAt: { gte: windowFor(range, now).since ?? new Date(0), lte: now } },
    }),
  ]);
  return { ...base, eventCount };
}

async function loadBaseMetrics(range: Range, now: Date): Promise<BaseMetrics> {
  const [funnel, acquisition, series, operations] = await Promise.all([
    loadFunnel(undefined, true),
    loadAcquisition(range, now),
    loadSeries(range, now),
    loadOperations(range, now),
  ]);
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
    quitMisses,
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
    prisma.user.count({ where: accounts }),
    prisma.sprint.count(),
    prisma.sprint.count({ where: { status: { not: SprintStatus.SETUP } } }),
    prisma.sprint.count({ where: { status: { in: FINISHED } } }),
    prisma.sprint.count({ where: { status: SprintStatus.PAUSED } }),
    prisma.sprint.count({ where: { status: SprintStatus.QUIT } }),
    prisma.sprint.count({ where: { status: SprintStatus.FAILED } }),
    prisma.sprint.count({ where: { status: SprintStatus.INCOMPLETE } }),
    prisma.executionTask.count({ where: { status: TaskStatus.COMPLETED } }),
    prisma.executionTask.count({
      where: { status: TaskStatus.MISSED, sprint: { status: { not: 'QUIT' } } },
    }),
    prisma.executionTask.findMany({
      where: { status: 'MISSED', sprint: { status: 'QUIT' } },
      select: { missedAt: true, sprint: { select: { quitAt: true } } },
    }),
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
    prisma.proofSubmission.groupBy({ by: ['verdict'], _count: { _all: true } }),
    prisma.user.count({ where: { ...accounts, lastActiveAt: { gte: ninetyDaysAgo } } }),
    prisma.moderationFlag.count({ where: { state: ModerationState.PENDING } }),
    prisma.safetyIncident.count({ where: { resolvedAt: null } }),
  ]);

  const missed =
    tasksMissed +
    quitMisses.filter((t) => t.missedAt?.getTime() !== t.sprint.quitAt?.getTime()).length;
  // Repeat sprints: users with more than one launched sprint.
  const repeatRows = await prisma.sprint.groupBy({
    by: ['userId'],
    where: { status: { not: SprintStatus.SETUP }, user: accounts },
    _count: { _all: true },
  });
  const repeatSprinters = repeatRows.filter((r) => (r._count?._all ?? 0) > 1).length;

  // ---- Intensity split -----------------------------------------------------
  const intensityRows = await prisma.sprint.groupBy({
    by: ['intensityLevel'],
    where: { status: { not: SprintStatus.SETUP } },
    _count: { _all: true },
  });

  const extractCount = (c: unknown): number => {
    if (typeof c === 'number') return c;
    if (c && typeof c === 'object') {
      const val =
        (c as Record<string, unknown>)._all ?? (c as Record<string, unknown>).verdict ?? 0;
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
    operations,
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
      tasksTotal: tasksCompleted + missed,
      tasksCompleted,
      tasksMissed: missed,
      completionRate: rate(tasksCompleted, tasksCompleted + missed),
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
      repeatRate: rate(repeatSprinters, repeatRows.length),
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
export { loadPeople } from './admin-people';
export type { PersonRow } from './admin-people';

export async function loadAcquisition(range: Range = '7d', now = new Date()) {
  const win = windowFor(range, now);
  const sinceDay = win.since ? win.since.toISOString().slice(0, 10) : undefined;

  const [visits, sessions, usersTotal, launched, newUsers, newSprints] = await Promise.all([
    prisma.pageVisit.findMany({
      where: sinceDay ? { day: { gte: sinceDay } } : {},
      select: { day: true, hour: true, path: true, source: true, count: true },
    }),
    // Distinct anonymous sessions that got as far as scoring an idea.
    prisma.l1Score.findMany({
      where: { createdAt: { gte: win.since ?? new Date(0), lte: now } },
      distinct: ['sessionId'],
      select: { sessionId: true },
    }),
    // Stocks - true as of now, not filtered by the window. See lib/range.ts.
    prisma.user.count({ where: accounts }),
    prisma.sprint.count({ where: { status: { not: SprintStatus.SETUP } } }),
    // Flows - what happened inside the window.
    prisma.user.count({
      where: { ...accounts, createdAt: { gte: win.since ?? new Date(0), lte: now } },
    }),
    prisma.analyticsEvent.count({
      where: { name: 'l2_sprint_launched', createdAt: { gte: win.since ?? new Date(0), lte: now } },
    }),
  ]);

  const cutoff = win.since ? bucketKey(win.since, 'hour') : null;
  const rows = visits.filter((v) => {
    const key = v.day + 'T' + String(v.hour).padStart(2, '0');
    return (!cutoff || key >= cutoff) && key <= bucketKey(now, 'hour');
  });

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
  };
}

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

export async function loadVisitorAnalytics(
  range: Range = '7d',
  now = new Date(),
): Promise<VisitorAnalytics> {
  const win = windowFor(range, now);
  const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);

  const since = win.since;

  const [liveSessions, windowSessions] = await Promise.all([
    prisma.visitorSession.findMany({
      where: { country: { not: 'Local' }, lastSeenAt: { gte: fiveMinutesAgo, lte: now } },
      select: { visitorId: true },
      distinct: ['visitorId'],
    }),
    prisma.visitorSession.findMany({
      where: { country: { not: 'Local' }, createdAt: { gte: since ?? new Date(0), lte: now } },
      select: { visitorId: true, country: true, city: true, device: true, browser: true, os: true },
    }),
  ]);

  const liveVisitors = liveSessions.length;
  const totalVisits = windowSessions.length;

  const uniqueVisitorIds = new Set(windowSessions.map((s) => s.visitorId));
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
}

export type EventRow = {
  id: string;
  name: string;
  createdAt: string;
  userId: string | null;
  sprintId: string | null;
  props: unknown;
};

export async function loadEvents(range: Range = '7d', now = new Date(), name?: string) {
  const win = windowFor(range, now);
  const where = { createdAt: { gte: win.since ?? new Date(0), lte: now } };
  const [counts, stream, total] = await Promise.all([
    prisma.analyticsEvent.groupBy({
      by: ['name'],
      where,
      _count: { _all: true },
      orderBy: { _count: { name: 'desc' } },
    }),
    prisma.analyticsEvent.findMany({
      where: { ...where, name },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
      props: Object.fromEntries(
        Object.entries(e.props && typeof e.props === 'object' ? e.props : {}).filter(
          ([key, value]) =>
            [
              'dayNumber',
              'day',
              'totalDays',
              'missed',
              'completed',
              'final',
              'recovery',
              'failed',
              'sent',
              'skipped',
              'run',
              'approved',
              'duration',
              'errors',
              'count',
            ].includes(key) && ['boolean', 'number'].includes(typeof value),
        ),
      ),
      createdAt: e.createdAt.toISOString(),
    })) as EventRow[],
  };
}

export type Series = { bucket: string; value: number }[];

export async function loadSeries(
  range: Range = '7d',
  now = new Date(),
): Promise<{
  views: Series;
  signups: Series;
  sprints: Series;
  deliverables: Series;
  events: Series;
  grain: Window['grain'];
}> {
  const win = windowFor(range, now);
  const skeleton = bucketSkeleton(win, now);
  const since = win.since ?? new Date(skeleton[0] + 'T00:00:00Z');
  const sinceDay = since.toISOString().slice(0, 10);

  const [visits, users, sprints, tasks, events] = await Promise.all([
    prisma.pageVisit.findMany({
      where: { day: { gte: sinceDay } },
      select: { day: true, hour: true, count: true },
    }),
    prisma.user.findMany({
      where: { ...accounts, createdAt: { gte: since, lte: now } },
      select: { createdAt: true },
    }),
    prisma.analyticsEvent.findMany({
      where: { name: 'l2_sprint_launched', createdAt: { gte: since, lte: now } },
      select: { createdAt: true },
    }),
    prisma.executionTask.findMany({
      where: { status: TaskStatus.COMPLETED, completedAt: { gte: since, lte: now } },
      select: { completedAt: true },
    }),
    prisma.analyticsEvent.findMany({
      where: { createdAt: { gte: since, lte: now } },
      select: { createdAt: true },
    }),
  ]);

  // Every bucket in the window, including the empty ones. A series that
  // silently omits its zeroes draws a rising line out of a quiet week.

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
      win.grain === 'hour' ? `${visit.day}T${String(visit.hour).padStart(2, '0')}` : visit.day;
    viewCounts.set(key, (viewCounts.get(key) ?? 0) + visit.count);
  }

  return {
    views: build(viewCounts),
    signups: build(bucket(users.map((u) => u.createdAt))),
    sprints: build(bucket(sprints.map((s) => s.createdAt))),
    deliverables: build(bucket(tasks.map((t) => t.completedAt))),
    events: build(bucket(events.map((e) => e.createdAt))),
    grain: win.grain,
  };
}
