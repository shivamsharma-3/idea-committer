import type { Metadata } from 'next';
import Link from 'next/link';
import { ModerationState, SprintStatus, StallReason } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { Badge } from '@/components/ui/badge';
import { WallOffer } from '@/components/wall-offer';
import { STALL_LABEL } from '@/lib/stall';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'The wall',
  description: 'Every sprint that was started and not finished.',
  // Public in the sense of "anyone with the link". Not handed to an index.
  robots: { index: false, follow: false },
};

/**
 * The wall.
 *
 * Laid out as a wall rather than a list, because the shape is the argument:
 * bricks of uneven width in courses that do not line up, each one somebody who
 * started this and stopped. A single-column list of the same rows reads as a
 * changelog, and a changelog is not a thing anybody looks at twice before
 * choosing Public.
 *
 * Only sprints whose owner chose Public appear. Entries are factual and
 * unembellished - the name, the idea, the day, and their own words. No
 * commentary from us, and nothing sortable by "worst".
 *
 * Where somebody asked for it there is one way to reach them, and it is
 * deliberately narrow: a message relayed by email, one direction, no contact
 * details crossing either way. See the wall offer route.
 */

/** Bricks of two widths, in a fixed repeating course. */
const SPANS = [
  'sm:col-span-3',
  'sm:col-span-2',
  'sm:col-span-2',
  'sm:col-span-3',
  'sm:col-span-2',
  'sm:col-span-3',
  'sm:col-span-3',
  'sm:col-span-2',
];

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

  /*
   * Where people actually stop, counted from the entries themselves.
   *
   * The only thing on this page worth more than the individual stories. A
   * reader deciding whether to start can see that most people did not run out
   * of willpower, they ran out of time - which is a problem with a fix, and the
   * fix is on the screen they are about to see.
   */
  const blockers = new Map<StallReason, number>();
  for (const entry of entries) {
    if (!entry.blockerTag || !(entry.blockerTag in STALL_LABEL)) continue;
    const key = entry.blockerTag as StallReason;
    blockers.set(key, (blockers.get(key) ?? 0) + 1);
  }
  const topBlockers = [...blockers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-14 sm:px-6">
      <p className="eyebrow">The record</p>
      <h1 className="display mt-5 text-[clamp(2.5rem,8vw,5rem)]">The wall</h1>
      <p className="mt-5 max-w-[46ch] text-[1rem] leading-relaxed text-muted-foreground">
        Everyone here chose Public before starting, knowing this is where it ends up. Private and
        Accountable sprints are never listed.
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

      {topBlockers.length > 0 && (
        <section className="mt-10">
          <p className="eyebrow">What actually stopped them</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {topBlockers.map(([reason, count]) => (
              <li
                key={reason}
                className="rounded-full border px-3 py-1.5 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground"
              >
                {STALL_LABEL[reason]}{' '}
                <span className="tabular-nums text-foreground">{count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {entries.length === 0 ? (
        /*
          The empty state carries a worked example.

          An empty wall understates the stakes at exactly the moment somebody is
          deciding whether to pick Public - the whole page reads as theoretical.
          Showing the shape of a real entry makes the consequence concrete
          before they choose it, which is the only reason this page exists.

          Marked as a placeholder, twice, and given an obviously invented name.
          A sample that could be mistaken for a real person would be worse than
          no sample at all.
        */
        <div className="mt-10">
          <div className="rounded-xl border border-dashed p-8 text-center sm:p-10">
            <p className="text-[0.9375rem]">Nobody on the wall yet.</p>
            <p className="mx-auto mt-2 max-w-[42ch] text-[0.875rem] leading-relaxed text-muted-foreground">
              Either nothing has been abandoned publicly, or nothing has been started.{' '}
              <Link href="/begin" className="link">
                Start something
              </Link>
              .
            </p>
          </div>

          <div className="mt-12">
            <p className="eyebrow">What an entry looks like</p>
            <p className="mt-2.5 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              If you choose Public and stop before the end, this is what appears here: the idea,
              the day you stopped, and the reason in your own words. Nothing else, and nothing we
              write ourselves.
            </p>

            <div
              aria-hidden
              className="card-rich relative mt-5 select-none p-5 opacity-60 grayscale"
            >
              <span className="absolute right-4 top-4 rounded-full border border-dashed px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground">
                Placeholder
              </span>

              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pr-28">
                <p className="text-[0.9375rem] font-medium">Sample entry</p>
                <p className="stat text-[0.75rem] text-muted-foreground">DAY 11/30</p>
              </div>

              <p className="mt-1 font-mono text-[0.75rem] text-muted-foreground">
                Paid newsletter for one industry
              </p>
              <p className="mt-2 text-[0.9375rem] leading-relaxed">
                Wrote four issues and got eleven subscribers, then went quiet for a week and could
                not face opening the drafts again.
              </p>
              <p className="mt-3 text-[0.8125rem] text-muted-foreground">
                Nobody real has stopped publicly yet. This one is written by us, to show the shape.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <ul className="mt-10 grid gap-3 sm:grid-cols-6">
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              className={`card-rich flex flex-col p-5 ${SPANS[index % SPANS.length]}`}
            >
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

              {/* How far they got, as a fact. Not sortable, not compared. */}
              {entry.totalDays > 0 && (
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-clay/60"
                    style={{
                      width: `${Math.min(100, Math.round((entry.quitDay / entry.totalDays) * 100))}%`,
                    }}
                  />
                </div>
              )}

              <p className="mt-3 text-[0.9375rem] leading-relaxed">{entry.quitReason}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {entry.blockerTag && entry.blockerTag in STALL_LABEL && (
                  <span className="rounded-full bg-muted px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground">
                    {STALL_LABEL[entry.blockerTag as StallReason]}
                  </span>
                )}
                {entry.cameBackAt && <Badge tone="accent">Came back and finished</Badge>}
              </div>

              {entry.helpWanted && !entry.cameBackAt && (
                <div className="mt-auto">
                  <WallOffer entryId={entry.id} idea={entry.idea} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
