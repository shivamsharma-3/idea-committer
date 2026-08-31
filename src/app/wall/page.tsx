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
    <div className="mx-auto w-full max-w-measure border-x px-4 py-14 sm:px-6">
      <p className="eyebrow">The record</p>
      <h1 className="display mt-5 text-[clamp(2.5rem,8vw,5rem)]">The wall</h1>
      <p className="mt-4 max-w-[40rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Everyone here chose Cohort or Public before they started, knowing this is where it ends up
        if they walk away. Private sprints are not listed and never will be. It is here because
        the completion rate on the homepage would be a marketing number without it.
      </p>

      {total > 0 && (
        <dl className="mt-10 grid grid-cols-2 border-l border-t sm:grid-cols-3">
          <div className="border-b border-r p-5">
            <dt className="eyebrow">Quit or failed</dt>
            <dd className="stat mt-2 text-[2rem]">{quit}</dd>
          </div>
          <div className="border-b border-r p-5">
            <dt className="eyebrow">Completed</dt>
            <dd className="stat mt-2 text-[2rem]">{completed}</dd>
          </div>
          {quitRate !== null && (
            <div className="border-b border-r p-5">
              <dt className="eyebrow">Quit rate</dt>
              <dd className="stat mt-2 text-[2rem]">{quitRate}%</dd>
            </div>
          )}
        </dl>
      )}

      {entries.length === 0 ? (
        <div className="mt-10 border border-dashed p-12 text-center">
          <p className="text-[0.9375rem]">Nobody on the wall yet.</p>
          <p className="mt-2 text-[0.875rem] text-muted-foreground">
            Either nothing has been abandoned publicly, or nothing has been started.{' '}
            <Link href="/ideas" className="link">
              Start something
            </Link>
            .
          </p>
        </div>
      ) : (
        <ul className="mt-10 border-t">
          {entries.map((entry) => (
            <li key={entry.id} className="border-b py-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-[0.9375rem] font-medium">
                  {entry.displayName}
                  {entry.quitCount > 1 && (
                    <span className="ml-2 text-[0.8125rem] font-normal text-muted-foreground">
                      quit #{entry.quitCount}
                    </span>
                  )}
                </p>
                <p className="stat text-[0.75rem] text-muted-foreground">
                  DAY {entry.quitDay}/{entry.totalDays}
                </p>
              </div>

              <p className="mt-1 font-mono text-[0.75rem] text-muted-foreground">{entry.idea}</p>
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
