import { EvidenceView } from '@/components/admin/evidence-view';
import type { Metadata } from 'next';

import {
  BookOpen,
  LayoutDashboard,
  Users,
  Activity,
  ShieldCheck,
  Globe2,
  LockKeyhole,
} from 'lucide-react';
import { AdminTools } from '@/components/admin/tools';
import { VisitorAnalyticsView } from '@/components/admin/visitor-analytics';
import { EventLog } from '@/components/admin/event-log';
import { Suspense } from 'react';
import { Prisma, ModerationState } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { loadOverview, loadEvents, loadVisitorAnalytics, isAdmin, loadPeople } from '@/lib/admin';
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

  const reported = await prisma.wallOfQuitters.findMany({
    where: {
      sprintId: {
        in: reports.filter((r) => r.subjectType === 'public_sprint').map((r) => r.subjectId),
      },
      isVisible: true,
      undoneAt: null,
      anonymized: false,
    },
    select: { sprintId: true, createdAt: true, idea: true, quitReason: true, displayName: true },
  });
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
      proof: flag.subjectType === 'proof',
      createdAt: flag.createdAt.toISOString(),
      title: `${flag.subjectType} · held from display`,
      body: flag.excerpt,
      categories: categoriesOf(flag.categories),
    })),
    ...reports.map((report) => ({
      id: report.id,
      kind: 'report' as const,
      wall: report.subjectType === 'public_sprint',
      createdAt: report.createdAt.toISOString(),
      title: `Reported ${report.subjectType} · ${report.reason}`,
      body:
        reported
          .filter((w) => w.sprintId === report.subjectId && w.createdAt <= report.createdAt)
          .map((w) => [w.displayName, w.idea, w.quitReason].join(' · '))
          .join('') +
        '\n' +
        (report.detail ?? 'No detail given.') +
        (report.autoTakedownAt
          ? `\nAuto-takedown at ${report.autoTakedownAt.toISOString()} if untouched.`
          : ''),
      categories: [],
    })),
  ];

  return items;
}

const pages = [
  ['overview', 'Overview', LayoutDashboard],
  ['research', 'Research', BookOpen],
  ['visitors', 'Visitors', Globe2],
  ['events', 'Events', Activity],
  ['people', 'Users', Users],
  ['queue', 'Review', ShieldCheck],
] as const;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; tab?: string; event?: string; filter?: string }>;
}) {
  const params = await searchParams;
  const range = parseRange(params.range);
  const [tab, label] = pages.find(([id]) => id === params.tab) ?? pages[0];
  if (!(await isAdmin())) {
    return (
      <div className="mx-auto w-full max-w-lg px-5 py-16">
        <div className="rounded-2xl border bg-card p-7 shadow-soft sm:p-10">
          <LockKeyhole className="mb-5 size-6 text-primary" />
          <p className="eyebrow">Restricted access</p>
          <h1 className="display mt-3 text-4xl">Admin dashboard</h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            {env.adminToken
              ? 'Use your private admin token for a 12-hour session. Sign out when you finish.'
              : 'Admin sign-in is disabled here. The owner must configure a separate ADMIN_TOKEN on this deployment. Preview access stays disabled.'}
          </p>
          {env.adminToken && <AdminLogin />}
        </div>
      </div>
    );
  }
  const ranged = tab !== 'research' && tab !== 'people' && tab !== 'queue';
  let content;
  try {
    if (tab === 'research') {
      const run = await prisma.analyticsEvent.findFirst({
        where: { name: 'research_run', props: { path: ['evidence'], not: Prisma.AnyNull } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, props: true },
      });
      content = <EvidenceView run={run} />;
    } else if (tab === 'people') {
      const filter =
        params.filter === 'review' ? 'review' : params.filter === 'active' ? 'active' : 'all';
      content = (
        <PeopleView key={filter} initial={await loadPeople({ filter })} initialFilter={filter} />
      );
    } else if (tab === 'queue') {
      const items = await loadQueue();
      content = (
        <section>
          <h2 className="display text-2xl">Review queue</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Oldest first within each group · Up to 25 incidents, 50 flags and 25 reports.
          </p>
          <ModerationQueue items={items} />
        </section>
      );
    } else if (tab === 'visitors') {
      content = (
        <section className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Counts opted-in tabs, excluding local traffic. One person can have multiple tabs.
          </p>
          <VisitorAnalyticsView visitors={await loadVisitorAnalytics(range)} />
        </section>
      );
    } else if (tab === 'events') {
      const event =
        typeof params.event === 'string' && /^[a-z0-9_]{1,80}$/.test(params.event)
          ? params.event
          : undefined;
      const events = await loadEvents(range, new Date(), event);
      content = (
        <section className="min-w-0">
          <p className="mb-4 text-sm text-muted-foreground">
            Totals cover the period. Search the latest 60 records by type.
          </p>
          <EventLog key={range + event} selected={event} {...events} />
        </section>
      );
    } else {
      content = <MetricsView key={range} metrics={await loadOverview(range)} />;
    }
  } catch {
    content = (
      <div className="rounded-xl border p-6" role="alert">
        <h2 className="font-semibold">Couldn’t load {label.toLowerCase()}</h2>
        <p className="mt-2 text-sm">Refresh to try again. Other sections may still be available.</p>
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-[72rem] px-4 pb-16 pt-6 sm:px-7 sm:pt-9">
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div>
          <p className="eyebrow mb-1">Off Paper / Admin</p>
          <h1 className="display text-4xl sm:text-5xl">
            {tab === 'overview' ? 'Sprint journal' : label}
          </h1>
        </div>
        <AdminTools />
      </header>
      <nav
        aria-label="Admin sections"
        className="mb-5 mt-4 grid grid-cols-3 border-b sm:flex sm:gap-x-7"
      >
        {pages.map(([id, title, Icon]) => (
          <a
            key={id}
            href={'/admin?tab=' + id + '&range=' + range}
            aria-current={id === tab ? 'page' : undefined}
            className="inline-flex min-h-14 flex-col justify-center items-center gap-1 sm:min-h-11 sm:flex-row border-b-2 border-transparent text-[.6875rem] font-medium text-muted-foreground hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary sm:gap-2 sm:text-sm"
          >
            <Icon className="size-4" aria-hidden />
            {title}
          </a>
        ))}
      </nav>
      {ranged && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-sm font-semibold">{RANGE_LABEL[range]}</h2>
            <span className="text-xs text-muted-foreground">
              As of {new Date().toISOString().slice(11, 16)} UTC
            </span>
          </div>
          <Suspense>
            <RangePicker current={range} />
          </Suspense>
        </div>
      )}
      {content}
    </div>
  );
}
