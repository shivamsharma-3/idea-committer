import type { Metadata } from 'next';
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
  const range = parseRange((await searchParams).range);
  let authorised = false;
  try {
    authorised = await isAdmin();
  } catch {
    authorised = false;
  }

  if (!authorised) {
    return (
      <div className="mx-auto w-full max-w-[42rem] px-6 py-20">
        <h1 className="display text-[2rem] leading-tight">Admin</h1>
        <p className="mt-3 max-w-[32rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {env.adminToken
            ? 'Enter the shared admin token. The session lasts 12 hours.'
            : 'ADMIN_TOKEN is not set in this environment, so there is nothing to sign in to yet.'}
        </p>
        {env.adminToken && <AdminLogin />}
      </div>
    );
  }

  let metrics = getDefaultMetrics(range);
  let queue: QueueItem[] = [];
  let roster: Awaited<ReturnType<typeof loadPeople>> = { people: [], nextCursor: null };

  try {
    const results = await Promise.all([
      computeMetrics(range),
      loadQueue(),
      loadPeople({ take: 100 }),
    ]);
    metrics = results[0];
    queue = results[1];
    roster = results[2];
  } catch (err) {
    console.error('Failed to load admin data:', err);
  }

  return (
    <div className="mx-auto w-full max-w-[76rem] px-6 py-10">
      {/*
        A wider measure than the rest of the site. Every other page is prose
        and wants 65 characters; this one is an instrument panel and wants as
        many readings side by side as the screen will carry.
      */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[0.6875rem] font-medium text-emerald-500">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
              </span>
              {metrics.visitors.liveVisitors} Live {metrics.visitors.liveVisitors === 1 ? 'Visitor' : 'Visitors'}
            </span>
            <span className="font-mono text-[0.6875rem] text-muted-foreground">
              {metrics.visitors.totalUniqueVisitors.toLocaleString()} Unique Visitors ({RANGE_LABEL[range]})
            </span>
          </div>
          <h1 className="display mt-2 text-[2rem] leading-tight">Instrument panel</h1>
          <p className="mt-1 text-[0.8125rem] text-muted-foreground">
            {RANGE_LABEL[range]}. Totals and rates are all time and say so.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <RangePicker current={range} />
          <p className="stat text-[0.75rem] tabular-nums text-muted-foreground">
            {metrics.generatedAt.toISOString().replace('T', ' ').slice(0, 19)} UTC
          </p>
          <a
            href="/api/admin/metrics"
            className="mt-1 inline-block font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Raw JSON
          </a>
        </div>
      </header>

      <div className="mt-6">
        <MetricsView metrics={metrics} />
      </div>

      <section className="surface mt-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
            <span aria-hidden className="h-3 w-px bg-primary" />
            People
          </h2>
          <a
            href="/api/admin/users"
            className="text-[0.8125rem] text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Raw JSON
          </a>
        </div>
        <PeopleView people={roster.people} />
      </section>

      <section className="surface mt-4 p-5 sm:p-6">
        <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
          <span aria-hidden className="h-3 w-px bg-primary" />
          Review queue
        </h2>
        <ModerationQueue items={queue} />
      </section>
    </div>
  );
}
