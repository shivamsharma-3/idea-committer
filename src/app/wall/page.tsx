import type { Metadata } from 'next';
import Link from 'next/link';
import type { Prisma, StallReason } from '@prisma/client';
import { ArrowRight, HandHeart, LockKeyhole, RotateCcw } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { publicEntry, openEntry } from '@/lib/wall';
import { STALL_LABEL, RECOVERY } from '@/lib/blockers';
import { Button } from '@/components/ui/button';
import { WallOffer } from '@/components/wall-offer';
import { Report } from '@/components/accountability/report';
import { Garden } from '@/components/accountability/garden';
import { ResetGuide } from '@/components/accountability/reset-guide';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Wall of Quitters',
  description: 'Where public sprints stopped and what to try next.',
  robots: { index: false, follow: false },
};
const pageSize = 12;

export default async function WallPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; blocker?: string; view?: string; page?: string }>;
}) {
  const params = await searchParams;
  const sort = params.sort === 'earliest' || params.sort === 'latest-day' ? params.sort : 'recent';
  const blocker =
    params.blocker && Object.hasOwn(STALL_LABEL, params.blocker)
      ? (params.blocker as StallReason)
      : undefined;
  const offers = params.view === 'help';
  const page = Number(params.page);
  const user = await getCurrentUser();
  const where: Prisma.WallOfQuittersWhereInput = {
    ...(offers ? openEntry : publicEntry),
    ...(blocker ? { blockerTag: blocker } : {}),
  };
  const orderBy: Prisma.WallOfQuittersOrderByWithRelationInput[] = [];
  if (sort !== 'recent') orderBy.push({ quitDay: sort === 'earliest' ? 'asc' : 'desc' });
  orderBy.push({ createdAt: 'desc' }, { id: 'asc' });
  const [total, open, matches, grouped] = await Promise.all([
    prisma.wallOfQuitters.count({ where: publicEntry }),
    prisma.wallOfQuitters.count({ where: openEntry }),
    prisma.wallOfQuitters.count({ where }),
    prisma.wallOfQuitters.groupBy({ by: ['blockerTag'], where: publicEntry, _count: true }),
  ]);
  const last = Math.max(1, Math.ceil(matches / pageSize));
  const current = Number.isInteger(page) && page > 0 ? Math.min(last, page) : 1;
  const entries = await prisma.wallOfQuitters.findMany({
    where,
    orderBy,
    skip: (current - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      sprintId: true,
      userId: true,
      displayName: true,
      idea: true,
      quitDay: true,
      totalDays: true,
      quitReason: true,
      blockerTag: true,
      helpWanted: true,
      cameBackAt: true,
      createdAt: true,
    },
  });
  function pageUrl(n: number) {
    const query = new URLSearchParams({ sort, page: String(n) });
    if (blocker) query.set('blocker', blocker);
    if (offers) query.set('view', 'help');
    return '/wall?' + query.toString() + '#entries';
  }
  return (
    <div className="mesh">
      <div className="mx-auto w-full max-w-measure px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <header className="grid items-center gap-6 border-b pb-8 sm:grid-cols-[1.55fr_1fr] sm:pb-10">
          <div>
            <p className="eyebrow flex items-center gap-3">
              <span className="h-px w-9 bg-primary" />
              Public sprints
            </p>
            <h1 className="display mt-5 text-[clamp(2.65rem,6.1vw,5.25rem)] leading-[1.05] tracking-[-.04em]">
              Wall of <em className="text-primary">Quitters</em>
            </h1>
            <p className="mt-4 max-w-[49ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              See where people stopped, what got in the way and where you can help.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Button asChild>
                <Link href={user ? '/dashboard' : '/begin'}>
                  {user ? 'My sprint' : 'Start a sprint'}
                  <ArrowRight data-arrow />
                </Link>
              </Button>
              {user ? (
                <Link href="/accountability" className="link text-sm">
                  Manage my entries
                </Link>
              ) : (
                <a className="link text-sm" href="#visibility">
                  What becomes public?
                </a>
              )}
            </div>
          </div>
          <div className="mx-auto w-full max-w-[18rem] sm:max-w-md">
            <Garden />
          </div>
        </header>
        {total > 0 ? (
          <section id="entries" className="mt-8 scroll-mt-24">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="display text-3xl">
                {total} public {total === 1 ? 'entry' : 'entries'}
              </h2>
              <Link
                className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                href={offers ? '/wall#entries' : '/wall?view=help#entries'}
              >
                <HandHeart size={17} />
                {offers ? 'Show all entries' : open + ' open to help'}
              </Link>
            </div>
            <form
              action="/wall#entries"
              method="get"
              className="mt-5 flex flex-wrap items-end gap-3"
            >
              <label className="min-w-0 flex-auto text-xs text-muted-foreground">
                Blocker
                <select
                  name="blocker"
                  key={blocker ?? 'all'}
                  defaultValue={blocker ?? ''}
                  className="mt-2 block h-10 w-full rounded-lg border bg-card px-3 text-sm text-foreground"
                >
                  <option value="">All blockers</option>
                  {(Object.keys(STALL_LABEL) as StallReason[]).map((k) => (
                    <option value={k} key={k}>
                      {STALL_LABEL[k]} ({grouped.find((g) => g.blockerTag === k)?._count ?? 0})
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 flex-auto text-xs text-muted-foreground">
                Show
                <select
                  name="view"
                  key={String(offers)}
                  defaultValue={offers ? 'help' : ''}
                  className="mt-2 block h-10 w-full rounded-lg border bg-card px-3 text-sm text-foreground"
                >
                  <option value="">Everyone</option>
                  <option value="help">Open to help</option>
                </select>
              </label>
              <label className="min-w-0 flex-auto text-xs text-muted-foreground">
                Sort by
                <select
                  name="sort"
                  key={sort}
                  defaultValue={sort}
                  className="mt-2 block h-10 w-full rounded-lg border bg-card px-3 text-sm text-foreground"
                >
                  <option value="recent">Most recent</option>
                  <option value="earliest">Earliest day</option>
                  <option value="latest-day">Furthest day</option>
                </select>
              </label>
              <Button>Apply filters</Button>
              {(blocker || offers || sort !== 'recent') && (
                <Link href="/wall#entries" className="link py-2 text-sm">
                  Clear
                </Link>
              )}
            </form>
            {matches === 0 ? (
              <p className="mt-6 rounded-xl border border-dashed p-6">
                No entries match these filters.{' '}
                <Link className="link" href="/wall#entries">
                  View all entries
                </Link>
              </p>
            ) : (
              <>
                <p className="mt-5 text-sm text-muted-foreground" role="status">
                  Showing {(current - 1) * pageSize + 1}–{(current - 1) * pageSize + entries.length}{' '}
                  of {matches}
                </p>
                <ul className="mt-4 grid items-start gap-5 md:grid-cols-2">
                  {entries.map((entry) => {
                    const tag =
                      entry.blockerTag && Object.hasOwn(STALL_LABEL, entry.blockerTag)
                        ? (entry.blockerTag as StallReason)
                        : null;
                    const mine = entry.userId === user?.id;
                    return (
                      <li
                        key={entry.id}
                        className="min-w-0 rounded-2xl border bg-card p-5 shadow-soft [overflow-wrap:anywhere] sm:p-7"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="eyebrow">
                            Day {entry.quitDay} of {entry.totalDays}
                          </p>
                          <time
                            dateTime={entry.createdAt.toISOString()}
                            className="text-xs text-muted-foreground"
                          >
                            {entry.createdAt.toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              timeZone: 'UTC',
                            })}
                          </time>
                        </div>
                        <Progress day={entry.quitDay} total={entry.totalDays} />
                        <h3 className="display mt-5 text-3xl leading-tight">{entry.idea}</h3>
                        <p className="mt-3 whitespace-pre-line text-[.9375rem] leading-relaxed">
                          {entry.quitReason}
                        </p>
                        <p className="mt-3 text-sm text-muted-foreground">
                          {entry.displayName}
                          {mine && ' · Your entry'}
                        </p>
                        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
                          {tag && (
                            <span className="rounded-full bg-muted px-3 py-1.5">
                              {STALL_LABEL[tag]}
                            </span>
                          )}
                          {entry.cameBackAt ? (
                            <span className="text-primary">Came back and finished</span>
                          ) : (
                            entry.helpWanted && (
                              <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                                <HandHeart size={15} />
                                Open to help
                              </span>
                            )
                          )}
                        </div>
                        {tag && (
                          <details className="mt-4 rounded-lg bg-primary/[.055] p-3 text-sm">
                            <summary className="cursor-pointer font-medium text-primary">
                              One idea for next time
                            </summary>
                            <p className="mt-2 leading-relaxed">
                              {RECOVERY[tag].step} {RECOVERY[tag].example}
                            </p>
                          </details>
                        )}
                        <div className="mt-4 border-t">
                          {mine ? (
                            <Link className="link mt-4 inline-block text-sm" href="/accountability">
                              Manage this entry
                            </Link>
                          ) : (
                            <>
                              {entry.helpWanted && !entry.cameBackAt && (
                                <WallOffer entryId={entry.id} idea={entry.idea} />
                              )}
                              <Report sprintId={entry.sprintId} />
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                  {entries.length % 2 === 1 && (
                    <li>
                      <ResetGuide />
                    </li>
                  )}
                </ul>
                {last > 1 && (
                  <nav
                    aria-label="Wall pages"
                    className="mt-6 flex flex-wrap items-center justify-center gap-5 text-sm"
                  >
                    {current > 1 && (
                      <Link className="link" href={pageUrl(current - 1)}>
                        Previous
                      </Link>
                    )}
                    <span>
                      Page {current} of {last}
                    </span>
                    {current < last && (
                      <Link className="link" href={pageUrl(current + 1)}>
                        Next
                      </Link>
                    )}
                  </nav>
                )}
              </>
            )}
          </section>
        ) : (
          <div className="my-8 flex items-start gap-3">
            <RotateCcw size={18} className="mt-1 shrink-0 text-primary" />
            <div>
              <h2 className="text-base font-medium">No public entries yet.</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Explore a fictional entry or try a reset for your own sprint.
              </p>
            </div>
          </div>
        )}
        <div className="mt-8 grid items-start gap-5 md:grid-cols-2">
          {total === 0 && (
            <section className="rounded-2xl border border-primary/20 bg-primary/[.045] p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="eyebrow">Example entry</p>
                <span className="stat text-xs">Day 4 of 7</span>
              </div>
              <Progress day={4} total={7} />
              <h2 className="display mt-5 text-3xl">A local hiking newsletter</h2>
              <blockquote className="mt-4 leading-relaxed">
                “I mapped out six routes and took photos for each one. By Thursday I still hadn’t
                written a single issue. One trail would have been enough.”
              </blockquote>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
                <p>Sam · Fictional example</p>
                <span className="rounded-full border bg-card px-3 py-1 text-xs">
                  Too little time
                </span>
              </div>
            </section>
          )}
          {entries.length % 2 === 0 && <ResetGuide />}
          <section
            id="visibility"
            className={
              'scroll-mt-24 rounded-2xl border p-5 sm:p-7 ' +
              (!total || entries.length % 2 === 1 ? 'md:col-span-2' : '')
            }
          >
            <h2 className="display flex items-start gap-3 text-2xl">
              <LockKeyhole size={19} className="mt-1 shrink-0 text-primary" />
              What becomes public?
            </h2>
            <p className="mt-3 max-w-[82ch] text-sm leading-relaxed text-muted-foreground">
              Only Public sprints appear here. If you quit or the sprint ends early after missed
              days, anyone can see your display name, idea, stopping day, reason and optional
              blocker. Your proof and email stay hidden.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Offers are opt-in. You can stop offers or remove an entry from your dashboard.
              Restoring a sprint removes its entry.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Progress({ day, total }: { day: number; total: number }) {
  return (
    <div aria-hidden className="mt-4 flex gap-1">
      {Array.from({ length: Math.max(1, Math.min(total, 40)) }, (_, i) => (
        <span
          key={i}
          className={
            'h-1.5 flex-1 rounded-sm ' +
            (i < Math.round((day / Math.max(total, 1)) * Math.min(total, 40))
              ? 'bg-primary/80'
              : 'bg-primary/15')
          }
        />
      ))}
    </div>
  );
}
