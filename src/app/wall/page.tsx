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
    <div className="mx-auto w-full max-w-measure px-4 py-14 sm:px-6">
      <p className="eyebrow">The record</p>
      <h1 className="display mt-5 text-[clamp(2.5rem,8vw,5rem)]">The wall</h1>
      <p className="mt-5 max-w-[46ch] text-[1rem] leading-relaxed text-muted-foreground">
        Everyone here chose Cohort or Public before starting, knowing this is where it ends up.
        Private sprints are never listed.
      </p>

      {total > 0 && (
        <dl className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="card-rich p-5">
            <dt className="eyebrow">Quit or failed</dt>
            <dd className="stat mt-2 text-[2rem]">{quit}</dd>
          </div>
          <div className="card-rich p-5">
            <dt className="eyebrow">Completed</dt>
            <dd className="stat mt-2 text-[2rem]">{completed}</dd>
          </div>
          {quitRate !== null && (
            <div className="card-rich p-5">
              <dt className="eyebrow">Quit rate</dt>
              <dd className="stat mt-2 text-[2rem]">{quitRate}%</dd>
            </div>
          )}
        </dl>
      )}

      {entries.length === 0 ? (
        /*
          The empty state carries a worked example.

          An empty wall understates the stakes at exactly the moment someone is
          deciding whether to pick Public - the whole page reads as theoretical.
          Showing the shape of a real entry makes the consequence concrete
          before they choose it, which is the only reason this page exists.

          Marked as an example and given an obviously placeholder name: a
          sample that could be mistaken for a real person would be worse than
          no sample at all.
        */
        <div className="mt-10">
          <div className="rounded-xl border border-dashed p-8 text-center sm:p-10">
            <p className="text-[0.9375rem]">Nobody on the wall yet.</p>
            <p className="mx-auto mt-2 max-w-[42ch] text-[0.875rem] leading-relaxed text-muted-foreground">
              Either nothing has been abandoned publicly, or nothing has been started.{' '}
              <Link href="/ideas" className="link">
                Start something
              </Link>
              .
            </p>
          </div>

          <div className="mt-12">
            <p className="eyebrow">What an entry looks like</p>
            <p className="mt-2.5 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              If you choose Public and stop before the end, this is what appears here: the idea,
              the day you stopped, and the reason in your own words. Nothing else, and nothing
              we write ourselves.
            </p>

            <div
              aria-hidden
              className="card-rich relative mt-5 select-none p-5 opacity-60 grayscale"
            >
              <span className="absolute right-4 top-4 rounded-full border border-dashed px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground">
                Example
              </span>

              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pr-24">
                <p className="text-[0.9375rem] font-medium">Sample entry</p>
                <p className="stat text-[0.75rem] text-muted-foreground">DAY 11/30</p>
              </div>

              <p className="mt-1 font-mono text-[0.75rem] text-muted-foreground">
                Paid newsletter for one industry
              </p>
              <p className="mt-2 text-[0.9375rem] leading-relaxed">
                Wrote four issues and got eleven subscribers, then went quiet for a week and
                could not face opening the drafts again.
              </p>
            </div>

            <p className="mt-3.5 text-[0.8125rem] text-muted-foreground">
              Private sprints never appear here, whatever happens.
            </p>
          </div>
        </div>
      ) : (
        <ul className="mt-10 space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="card-rich p-5">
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
