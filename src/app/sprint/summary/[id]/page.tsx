import { closedByQuit } from '@/lib/accountability';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ProofType, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { stripMarkdown } from '@/lib/prose';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your sprint',
  robots: { index: false, follow: false },
};

/**
 * The end of a sprint.
 *
 * Until this existed, finishing produced nothing: a completed sprint left the
 * ACTIVE/PAUSED set the dashboard reads, fell through every branch, and landed
 * on "No sprint running. Pick something to build." Thirty-eight days of proven
 * work, and the product's reply was to offer you a new idea. The completion
 * email's "Open my summary" button pointed at that same screen.
 *
 * So this page is the payoff the whole commitment device is selling. Two rules
 * shaped it:
 *
 *  - It is a record, not a trophy. Missed and skipped days are shown next to
 *    completed ones, because a summary that quietly drops them is the same
 *    dishonesty as a to-do list you delete the hard items from.
 *  - The artefacts come first. What someone actually wants afterwards is the
 *    list of things that now exist and the links to them - that is the
 *    portfolio piece, and it is built entirely from proof they already
 *    submitted.
 */
import { SaleProgress } from '@/components/sale-progress';
export default async function SummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const user = await getCurrentUser();
  if (!user) redirect(`/register?intent=returning&to=/sprint/summary/${encodeURIComponent(id)}`);

  const sprint = await prisma.sprint.findFirst({
    where: { id, userId: user.id },
    include: { plan: true, idea: true,salesProgress:true },
  });
  if (!sprint) notFound();

  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
  });

  const completed = tasks.filter((t) => t.status === TaskStatus.COMPLETED);
  const skipped = tasks.filter((t) => t.status === TaskStatus.OVERRIDDEN);
  const missed = tasks.filter((t) => t.status === TaskStatus.MISSED && !closedByQuit(t, sprint));
  const hours = completed.reduce((sum, t) => sum + t.estimatedHours, 0);

  // The artefacts: everything they pointed at as proof that still resolves as
  // a link. This is the part worth keeping.
  const artefacts = completed
    .filter((t) => t.proofType === ProofType.URL || isHttpUrl(t.proofStorageUrl ?? t.proofContent))
    .map((t) => ({
      day: t.dayNumber,
      title: t.taskTitle,
      url: (t.proofStorageUrl ?? t.proofContent ?? '').trim(),
    }))
    .filter((a) => isHttpUrl(a.url));

  const ended = sprint.completedAt ?? sprint.quitAt;
  const outcome = OUTCOME[sprint.status] ?? OUTCOME.default;
  const live = sprint.status === SprintStatus.ACTIVE || sprint.status === SprintStatus.PAUSED;

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-12 sm:px-6">
      <p className="eyebrow">{outcome.eyebrow}</p>
      <h1 className="display mt-4 text-[clamp(2rem,6vw,3.25rem)]">{outcome.title}</h1>
      <p className="mt-4 max-w-[52ch] text-[1rem] leading-relaxed text-muted-foreground">
        {outcome.body(completed.length, tasks.length)}
      </p>

      {sprint.status === SprintStatus.COMPLETED && (
        <Button className="mt-5" asChild>
          <Link href="/get-users">Find users</Link>
        </Button>
      )}

      {(live||sprint.status===SprintStatus.COMPLETED||sprint.status===SprintStatus.INCOMPLETE)&&<SaleProgress sprintId={sprint.id} initial={sprint.salesProgress} trial={(sprint.idea?.research as {trial?:string}|null)?.trial} currency={(sprint.idea?.research as {currency?:string}|null)?.currency}/>}
      {/* ---- What you committed to -------------------------------------- */}
      <div className="mt-8 border-l-2 border-primary bg-muted/40 p-4">
        <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
          Your commitment
        </p>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{sprint.commitment}</p>
      </div>

      {/* ---- The numbers, all of them ------------------------------------ */}
      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
        <Stat label="Days proved" value={completed.length} tone="good" />
        <Stat
          label="Days missed"
          value={missed.length}
          tone={missed.length > 0 ? 'bad' : 'plain'}
        />
        <Stat label="Days skipped" value={skipped.length} />
        <Stat label="Estimated hours" value={Number(hours.toFixed(2))} />
      </dl>

      {ended && (
        <p className="stat mt-5 text-[0.8125rem] text-muted-foreground">
          {sprint.status === SprintStatus.COMPLETED ? 'Completed' : 'Ended'}{' '}
          {ended.toLocaleDateString('en-US', {
            timeZone: sprint.timezone,
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
      )}

      {/* ---- What exists now --------------------------------------------- */}
      {artefacts.length > 0 && (
        <section className="mt-10">
          <h2 className="display text-[1.375rem]">Links you submitted</h2>
          <ul className="mt-5 divide-y border-y">
            {artefacts.map((artefact) => (
              <li key={artefact.day} className="flex items-baseline gap-4 py-3">
                <span className="stat w-8 shrink-0 text-[0.75rem] text-muted-foreground">
                  {String(artefact.day).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.9375rem] leading-snug">
                    {stripMarkdown(artefact.title)}
                  </span>
                  <a
                    href={artefact.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-0.5 block truncate text-[0.8125rem] text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  >
                    {artefact.url}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- Day by day --------------------------------------------------- */}
      <section className="mt-12">
        <h2 className="display text-[1.375rem]">Daily record</h2>
        <p className="mt-3 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Expand a day to see your proof and feedback.
        </p>

        <ol className="mt-6 divide-y border-y">
          {tasks.map((task) => {
            const state = closedByQuit(task, sprint) ? STATE.LOCKED : STATE[task.status];
            const proof = (task.proofStorageUrl ?? task.proofContent ?? '').trim();

            return (
              <li key={task.id} className="py-4">
                <div className="flex items-baseline gap-4">
                  <span className="stat w-8 shrink-0 text-[0.75rem] text-muted-foreground">
                    {String(task.dayNumber).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="text-[0.9375rem] leading-snug">{task.taskTitle}</span>
                      <span className={cn('stat shrink-0 text-[0.6875rem]', state.className)}>
                        {state.label}
                      </span>
                    </div>

                    {(proof || task.proofReviewNote) && (
                      <details className="mt-1">
                        <summary className="cursor-pointer py-1 text-sm font-medium text-primary">
                          View details<span className="sr-only"> for day {task.dayNumber}</span>
                        </summary>
                        {proof && (
                          <p className="mt-1.5 break-words text-[0.8125rem] leading-relaxed text-muted-foreground">
                            {isHttpUrl(proof) ? (
                              <a
                                href={proof}
                                target="_blank"
                                rel="noreferrer noopener"
                                className="underline underline-offset-4 hover:text-foreground"
                              >
                                {proof}
                              </a>
                            ) : (
                              <span className="whitespace-pre-wrap">{proof}</span>
                            )}
                          </p>
                        )}

                        {task.proofReviewNote && (
                          <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
                            {task.proofReviewNote}
                          </p>
                        )}
                      </details>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* ---- Onward -------------------------------------------------------- */}
      <section className="mt-12 border-t pt-8">
        <div className="flex flex-wrap items-center gap-3">
          {live ? (
            <Button asChild>
              <Link href="/dashboard">Back to your sprint</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href="/begin">Start something else</Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <a href="/api/account/export" download>
              Download everything as JSON
            </a>
          </Button>
        </div>
        <p className="mt-4 max-w-[52ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
          Your export includes all sprints, tasks, proof and review notes.
        </p>
      </section>
    </div>
  );
}

const OUTCOME: Record<
  string,
  { eyebrow: string; title: string; body: (done: number, total: number) => string }
> = {
  [SprintStatus.COMPLETED]: {
    eyebrow: 'Finished',
    title: 'You finished it.',
    body: (done, total) => `You submitted proof for all ${total} days.`,
  },
  [SprintStatus.INCOMPLETE]: {
    eyebrow: 'Reached the end',
    title: 'You got to the end.',
    body: (done, total) =>
      `${done} of ${total} days proved. Not every day landed, and the record below says which - but you were still there on the last day, which is more than most.`,
  },
  [SprintStatus.FAILED]: {
    eyebrow: 'Closed',
    title: 'This one closed early.',
    body: (done) =>
      `${done} days of work exist that did not before. That is real whatever the status column says.`,
  },
  [SprintStatus.QUIT]: {
    eyebrow: 'Ended',
    title: 'You ended this one.',
    body: (done) =>
      `${done} days were proved before you stopped. The work is still yours, and it is listed below.`,
  },
  default: {
    eyebrow: 'In progress',
    title: 'Where you are so far.',
    body: (done, total) => `${done} of ${total} days proved. This sprint is still running.`,
  },
};

const STATE: Record<TaskStatus, { label: string; className: string }> = {
  COMPLETED: { label: 'PROVED', className: 'text-primary' },
  OVERRIDDEN: { label: 'SKIPPED', className: 'text-muted-foreground' },
  MISSED: { label: 'MISSED', className: 'text-destructive/80' },
  UNLOCKED: { label: 'OPEN', className: 'text-muted-foreground' },
  IN_PROGRESS: { label: 'OPEN', className: 'text-muted-foreground' },
  DISPUTED: { label: 'OPEN', className: 'text-muted-foreground' },
  LOCKED: { label: 'NOT REACHED', className: 'text-muted-foreground' },
};

function Stat({
  label,
  value,
  tone = 'plain',
}: {
  label: string;
  value: number;
  tone?: 'good' | 'bad' | 'plain';
}) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd
        className={cn(
          'stat mt-1.5 text-[2rem] leading-none',
          tone === 'good' && 'text-primary',
          tone === 'bad' && 'text-destructive/80',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
