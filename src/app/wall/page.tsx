import type { Metadata } from 'next';
import Link from 'next/link';
import { ModerationState, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'The wall',
  description: 'Every sprint that was started and not finished.',
  // Public in the sense of "anyone with the link". Not handed to an index.
  robots: { index: false, follow: false },
};

/**
 * Screen 16.
 *
 * Only sprints whose owner chose Cohort or Public appear here; a Private
 * sprint writes no row at all. Entries are factual and unembellished — the
 * name, the idea, the day, and their own words. No commentary from us, and
 * nothing sortable by "worst".
 */
export default async function WallPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string }>;
}) {
  const { sort } = await searchParams;

  const orderBy =
    sort === 'earliest'
      ? { quitDay: 'asc' as const }
      : sort === 'latest-day'
        ? { quitDay: 'desc' as const }
        : { createdAt: 'desc' as const };

  const [entries, quit, completed] = await Promise.all([
    prisma.wallOfQuitters.findMany({
      where: { isVisible: true, moderation: { not: ModerationState.REMOVED }, undoneAt: null },
      orderBy,
      take: 100,
    }),
    prisma.sprint.count({
      where: { status: { in: [SprintStatus.QUIT, SprintStatus.FAILED] } },
    }),
    prisma.sprint.count({ where: { status: SprintStatus.COMPLETED } }),
  ]).catch(() => [[], 0, 0] as const);

  const total = quit + completed;
  const quitRate = total > 0 ? Math.round((quit / total) * 100) : null;

  return (
    <div className="mx-auto w-full max-w-[52rem] px-6 py-14">
      <h1 className="display text-[2rem] leading-tight sm:text-[2.5rem]">The wall</h1>
      <p className="mt-4 max-w-[40rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Everyone here chose Cohort or Public before they started, knowing this is where it ends up
        if they walk away. Private sprints are not listed and never will be. It is here because
        the completion rate on the homepage would be a marketing number without it.
      </p>

      {total > 0 && (
        <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 border-y border-border py-5">
          <div>
            <dt className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">
              Quit or failed
            </dt>
            <dd className="mt-1 font-serif text-[1.75rem] tabular-nums">{quit}</dd>
          </div>
          <div>
            <dt className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">
              Completed
            </dt>
            <dd className="mt-1 font-serif text-[1.75rem] tabular-nums">{completed}</dd>
          </div>
          {quitRate !== null && (
            <div>
              <dt className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">
                Quit rate
              </dt>
              <dd className="mt-1 font-serif text-[1.75rem] tabular-nums">{quitRate}%</dd>
            </div>
          )}
        </dl>
      )}

      {entries.length === 0 ? (
        <div className="mt-10 rounded-xl border border-dashed border-border p-10 text-center">
          <p className="text-[0.9375rem]">Nobody on the wall yet.</p>
          <p className="mt-2 text-[0.875rem] text-muted-foreground">
            Either nothing has been abandoned publicly, or nothing has been started.{' '}
            <Link href="/" className="underline underline-offset-4 hover:text-foreground">
              Start something
            </Link>
            .
          </p>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-border">
          {entries.map((entry) => (
            <li key={entry.id} className="py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-[0.9375rem] font-medium">
                  {entry.displayName}
                  {entry.quitCount > 1 && (
                    <span className="ml-2 text-[0.8125rem] font-normal text-muted-foreground">
                      quit #{entry.quitCount}
                    </span>
                  )}
                </p>
                <p className="text-[0.8125rem] tabular-nums text-muted-foreground">
                  Day {entry.quitDay} of {entry.totalDays}
                </p>
              </div>

              <p className="mt-1 text-[0.875rem] text-muted-foreground">{entry.idea}</p>
              <p className="mt-2 text-[0.9375rem] leading-relaxed">{entry.quitReason}</p>

              {entry.cameBackAt && (
                <Badge tone="accent" className="mt-2.5">
                  Came back and finished
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
