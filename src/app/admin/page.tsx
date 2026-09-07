import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ModerationState } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { computeMetrics, getDefaultMetrics, isAdmin, loadPeople } from '@/lib/admin';
import { env } from '@/lib/env';
import { AdminLogin } from '@/components/admin/admin-login';
import { MetricsView } from '@/components/admin/metrics-view';
import { PeopleView } from '@/components/admin/people-view';
import { RangePicker } from '@/components/admin/range-picker';
import { parseRange, RANGE_LABEL } from '@/lib/range';
import { ModerationQueue, type QueueItem } from '@/components/admin/moderation-queue';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
};

function categoriesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, flagged]) => Boolean(flagged))
      .map(([name]) => name);
  }
  return [];
}

async function loadQueue(): Promise<QueueItem[]> {
  try {
    const [flags, incidents, reports] = await Promise.all([
      prisma.moderationFlag.findMany({
        where: { state: ModerationState.PENDING },
        orderBy: { createdAt: 'asc' },
        take: 50,
      }),
      prisma.safetyIncident.findMany({
        where: { resolvedAt: null },
        orderBy: { createdAt: 'asc' },
        include: { user: { select: { email: true } } },
        take: 25,
      }),
      prisma.report.findMany({
        where: { resolvedAt: null },
        orderBy: { createdAt: 'asc' },
        take: 25,
      }),
    ]);

    const items: QueueItem[] = [
      ...incidents.map((incident) => ({
        id: incident.id,
        kind: 'incident' as const,
        createdAt: incident.createdAt.toISOString(),
        title: `Safety incident · ${incident.user?.email ?? 'Unknown user'}`,
        body: incident.notifiedAt
          ? `Alert sent ${incident.notifiedAt.toISOString()}. Sprint paused, crisis resources delivered. Confirm a person has followed up.`
          : 'Alert was not delivered. Follow up directly and check the email provider.',
        categories: categoriesOf(incident.categories),
      })),
      ...flags.map((flag) => ({
        id: flag.id,
        kind: 'flag' as const,
        createdAt: flag.createdAt.toISOString(),
        title: `${flag.subjectType} · held from display`,
        body: flag.excerpt,
        categories: categoriesOf(flag.categories),
      })),
      ...reports.map((report) => ({
        id: report.id,
        kind: 'report' as const,
        createdAt: report.createdAt.toISOString(),
        title: `Reported ${report.subjectType} · ${report.reason}`,
        body:
          (report.detail ?? 'No detail given.') +
          (report.autoTakedownAt
            ? `\nAuto-takedown at ${report.autoTakedownAt.toISOString()} if untouched.`
            : ''),
        categories: [],
      })),
    ];

    return items;
  } catch (err) {
    console.error('Failed to load queue:', err);
    return [];
  }
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  let range = parseRange(undefined);
  try {
    const rawParams = await Promise.resolve(searchParams).catch(() => ({ range: '7d' }));
    range = parseRange(rawParams?.range);
  } catch {
    range = parseRange(undefined);
  }

  let authorised = false;
  try {
    authorised = await isAdmin();
  } catch {
    authorised = false;
  }

  if (!authorised) {
    const tokenExists = Boolean(env.adminToken);
    return (
      <div className="mx-auto w-full max-w-[42rem] px-6 py-20">
        <h1 className="display text-[2rem] leading-tight">Admin</h1>
        <p className="mt-3 max-w-[32rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {tokenExists
            ? 'Enter the shared admin token. The session lasts 12 hours.'
            : 'ADMIN_TOKEN is not set in this environment, so there is nothing to sign in to yet.'}
        </p>
        {tokenExists && <AdminLogin />}
      </div>
    );
  }

  let metrics = getDefaultMetrics(range);
  let queue: QueueItem[] = [];
  let roster: Awaited<ReturnType<typeof loadPeople>> = { people: [], nextCursor: null };

  try {
    const results = await Promise.all([
      computeMetrics(range).catch((err) => {
        console.error('computeMetrics failed:', err);
        return getDefaultMetrics(range);
      }),
      loadQueue().catch((err) => {
        console.error('loadQueue failed:', err);
        return [];
      }),
      loadPeople({ take: 100 }).catch((err) => {
        console.error('loadPeople failed:', err);
        return { people: [], nextCursor: null };
      }),
    ]);
    metrics = results[0] ?? getDefaultMetrics(range);
    queue = results[1] ?? [];
    roster = results[2] ?? { people: [], nextCursor: null };
  } catch (err) {
    console.error('Failed to load admin data:', err);
  }

  const cleanMetrics = JSON.parse(JSON.stringify(metrics ?? getDefaultMetrics(range)));
  const cleanPeople = JSON.parse(JSON.stringify(roster?.people ?? []));
  const cleanQueue = JSON.parse(JSON.stringify(queue ?? []));

  const liveCount = cleanMetrics?.visitors?.liveVisitors ?? 0;
  const uniqueCount = cleanMetrics?.visitors?.totalUniqueVisitors ?? 0;
  const generatedAtStr = String(cleanMetrics?.generatedAt ?? new Date().toISOString()).replace('T', ' ').slice(0, 19);

  return (
    <div className="mx-auto w-full max-w-[76rem] px-4 py-6 sm:px-6 sm:py-10">
      {/* ---- Page header ---- */}
      <header className="border-b pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[0.6875rem] font-medium text-emerald-500">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                </span>
                {liveCount} Live
              </span>
              <span className="font-mono text-[0.6875rem] text-muted-foreground">
                {uniqueCount.toLocaleString()} unique · {RANGE_LABEL[range]}
              </span>
            </div>
            <h1 className="display mt-2 text-[1.75rem] leading-tight sm:text-[2rem]">Instrument panel</h1>
            <p className="mt-1 text-[0.8125rem] text-muted-foreground">
              {RANGE_LABEL[range]}. Totals and rates are all time and say so.
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            <Suspense fallback={<div className="h-7 w-36 rounded-lg bg-muted/40 animate-pulse" />}>
              <RangePicker current={range} />
            </Suspense>
            <p className="stat text-[0.6875rem] tabular-nums text-muted-foreground">
              {generatedAtStr} UTC
            </p>
            <div className="flex items-center gap-3">
              <a href="/api/admin/metrics" className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground underline underline-offset-4 hover:text-foreground">
                Metrics JSON
              </a>
              <a href="/api/admin/users" className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground underline underline-offset-4 hover:text-foreground">
                Users JSON
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* ---- Metrics tabs ---- */}
      <div className="mt-5">
        <MetricsView metrics={cleanMetrics} />
      </div>

      {/* ---- People ---- */}
      <section className="surface mt-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
            <span aria-hidden className="h-3 w-px bg-primary" />
            People
            <span className="ml-1 rounded bg-muted-foreground/15 px-1.5 py-0.5 text-[0.625rem] tabular-nums">
              {cleanPeople.length}
            </span>
          </h2>
        </div>
        <PeopleView people={cleanPeople} />
      </section>

      {/* ---- Moderation queue ---- */}
      <section className="surface mt-4 p-4 sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
            <span aria-hidden className="h-3 w-px bg-primary" />
            Review queue
            {cleanQueue.length > 0 && (
              <span className="ml-1 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[0.625rem] tabular-nums text-rose-500">
                {cleanQueue.length}
              </span>
            )}
          </h2>
        </div>
        <ModerationQueue items={cleanQueue} />
      </section>
    </div>
  );
}
