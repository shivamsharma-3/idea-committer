import type { Metadata } from 'next';
import { ModerationState } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { computeMetrics, isAdmin, loadPeople } from '@/lib/admin';
import { env } from '@/lib/env';
import { AdminLogin } from '@/components/admin/admin-login';
import { MetricsView } from '@/components/admin/metrics-view';
import { PeopleView } from '@/components/admin/people-view';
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

  const items: QueueItem[] = [
    ...incidents.map((incident) => ({
      id: incident.id,
      kind: 'incident' as const,
      createdAt: incident.createdAt.toISOString(),
      title: `Safety incident · ${incident.user.email}`,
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
}

export default async function AdminPage() {
  const authorised = await isAdmin();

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

  const [metrics, queue, roster] = await Promise.all([
    computeMetrics(),
    loadQueue(),
    loadPeople({ take: 100 }),
  ]);

  return (
    <div className="mx-auto w-full max-w-[62rem] px-6 py-14">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="display text-[2rem] leading-tight">Admin</h1>
        <a
          href="/api/admin/metrics"
          className="text-[0.8125rem] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          Raw JSON
        </a>
      </header>

      <div className="mt-10">
        <MetricsView metrics={metrics} />
      </div>

      <section className="mt-12 border-t pt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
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

      <section className="mt-12 border-t pt-8">
        <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          Review queue
        </h2>
        <ModerationQueue items={queue} />
      </section>
    </div>
  );
}
