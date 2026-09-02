import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Phase, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { PHASE_LABEL, PHASE_PURPOSE, phaseForIndex } from '@/lib/phases';
import { COST_LABEL, DIFFICULTY_LABEL, TTFD_LABEL, CATEGORY_LABEL } from '@/lib/ideas';
import { cn } from '@/lib/utils';
import { stripMarkdown } from '@/lib/prose';
import { readDraft } from '@/lib/sprint';
import { PlanProgress } from '@/components/plan-progress';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your plan',
  robots: { index: false, follow: false },
};

/**
 * The whole sprint, on one page.
 *
 * Everything else in the product shows exactly one day, which is the point -
 * but a person who only ever sees one day is following instructions they
 * cannot evaluate. They do not know why it runs 38 days rather than 30, why
 * day 22 is harder than day 4, or where the money is supposed to come from.
 * That is the state people quit from, and they quit calling it "this felt
 * pointless" rather than "this was too hard".
 *
 * So this page exists to be read once, before day one, and returned to on a
 * bad day. It is the only place that surfaces `plan.rationale` - the model's
 * own reasoning about the shape of the sprint, which until now was written to
 * the database and never shown to anyone.
 */
export default async function PlanPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/register');

  const sprint = await prisma.sprint.findFirst({
    where: {
      userId: user.id,
      status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] },
    },
    orderBy: { createdAt: 'desc' },
    include: { plan: true, idea: true },
  });

  if (!sprint) redirect('/dashboard');
  // A plan row means the outline exists, which is all this page needs. It is
  // deliberately reachable while the days are still being written.
  if (!sprint.plan) redirect('/sprint/pace');

  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
    select: {
      dayNumber: true,
      taskTitle: true,
      deliverable: true,
      estimatedHours: true,
      status: true,
      dependsOn: true,
    },
  });

  /*
   * The whole plan, written or not.
   *
   * Stage 1 produces a title for every day before stage 2 expands any of them,
   * and that outline is persisted with the plan - so the complete shape of the
   * sprint is knowable from the moment the plan opens, minutes before the last
   * day is written. Showing a spinner over the top of that was hiding
   * information we already had.
   *
   * Days are therefore built from the outline and merged with whatever has
   * been expanded. An unwritten day still shows its real title and its real
   * phase; only the detail is pending.
   */
  const draft = readDraft(sprint.plan);
  const titles = draft?.outline.titles ?? [];
  const total = Math.max(sprint.plan.totalTasks, titles.length, tasks.length);
  const byDay = new Map(tasks.map((task) => [task.dayNumber, task]));

  type PlanDay = {
    dayNumber: number;
    title: string;
    phase: Phase;
    task: (typeof tasks)[number] | null;
  };

  const days: PlanDay[] = Array.from({ length: total }, (_, index) => {
    const task = byDay.get(index + 1) ?? null;
    return {
      dayNumber: index + 1,
      // The expanded title is the tidied one, so prefer it when it exists.
      title: task?.taskTitle ?? titles[index] ?? `Day ${index + 1}`,
      // Position, not the stored value: a plan re-dated by a skip keeps its
      // stored phases, and position is what the rules actually key off.
      phase: phaseForIndex(index, total),
      task,
    };
  });

  const written = tasks.length;
  const complete = written >= total;
  const totalHours = tasks.reduce((sum, task) => sum + task.estimatedHours, 0);
  const idea = sprint.idea;

  const groups: Array<{ phase: Phase; days: PlanDay[] }> = [];
  for (const day of days) {
    const last = groups[groups.length - 1];
    if (last && last.phase === day.phase) last.days.push(day);
    else groups.push({ phase: day.phase, days: [day] });
  }

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-12 sm:px-6">
      <div className="flex items-baseline justify-between gap-4">
        <p className="eyebrow">The whole plan</p>
        <Link
          href="/dashboard"
          className="text-[0.8125rem] text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to today
        </Link>
      </div>

      <h1 className="display mt-4 text-[clamp(1.75rem,5vw,2.75rem)]">
        {idea?.name ?? sprint.ideaText ?? 'Your sprint'}
      </h1>

      {!complete && <PlanProgress done={written} total={total} />}

      {idea?.description && (
        <p className="mt-4 max-w-[54ch] text-[1rem] leading-relaxed text-muted-foreground">
          {idea.description}
        </p>
      )}

      {/* ---- What you said you would do --------------------------------- */}
      <div className="mt-8 border-l-2 border-primary bg-muted/40 p-4">
        <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
          What counts as finished
        </p>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{sprint.commitment}</p>
      </div>

      {/* ---- The shape, in numbers -------------------------------------- */}
      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Fact label="Length" value={`${sprint.totalDuration} days`} />
        <Fact label="Pace" value={PACE_LABEL[sprint.plan.pace]} />
        <Fact
          label="Total effort"
          value={complete ? `~${Math.round(totalHours)} hours` : `~${Math.round(totalHours)} hours so far`}
        />
        <Fact
          label="First revenue"
          value={idea ? TTFD_LABEL[idea.timeToFirstDollar] : 'Depends on the idea'}
        />
        {idea && <Fact label="Upfront cost" value={COST_LABEL[idea.upfrontCost]} />}
        {idea && <Fact label="Difficulty" value={DIFFICULTY_LABEL[idea.difficulty]} />}
        {idea && <Fact label="Category" value={CATEGORY_LABEL[idea.category]} />}
        <Fact
          label="Ends"
          value={
            sprint.endDate
              ? sprint.endDate.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
              : '—'
          }
        />
      </dl>

      {/* ---- Why it is shaped this way ---------------------------------- */}
      {sprint.plan.rationale && (
        <section className="mt-12">
          <h2 className="display text-[1.375rem]">Why this many days.</h2>
          <p className="mt-3 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            {sprint.plan.rationale}
          </p>

          {/*
            The one place the thing that wrote this plan is named, and it is
            named where its reasoning is shown rather than in a marketing
            line. It is deliberately NOT the name of the proof reviewer or of
            the coach you reach when stuck - those answer different questions,
            and one label over three jobs would make all three vaguer.
          */}
          <details className="mt-6 max-w-[58ch]">
            <summary className="cursor-pointer text-[0.875rem] text-muted-foreground hover:text-foreground">
              What wrote this
            </summary>
            <div className="mt-3 text-[0.875rem] leading-relaxed text-muted-foreground">
              <p>
                The <span className="text-foreground">Commitment Architect</span>. Given your idea,
                your deadline and the time you said you have, it works out what the finished thing
                actually is, what has to exist before what, and where each day&rsquo;s work stops.
                For every day it writes what done looks like and what proof would settle it —
                which is why most days can be checked by a program rather than an opinion.
              </p>
              <p className="mt-3">
                It is not finished with the plan when the plan is written. If you stop, it reads
                what actually happened — how long your finished days really took against what you
                committed to — and rebuilds the days that are left.
              </p>
            </div>
          </details>
        </section>
      )}

      {/* ---- The four phases -------------------------------------------- */}
      <section className="mt-12">
        <h2 className="display text-[1.375rem]">How it gets harder.</h2>
        <p className="mt-3 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          The sprint is deliberately not flat. Each phase changes how much a day asks of you and
          how strictly the proof is checked.
        </p>

        <div className="mt-6 space-y-4">
          {groups.map((group) => {
            const first = group.days[0]!.dayNumber;
            const last = group.days[group.days.length - 1]!.dayNumber;
            const current = sprint.currentPhase === group.phase;

            return (
              <div
                key={group.phase}
                className={cn(
                  'rounded-xl border p-5',
                  current && 'border-primary bg-primary/[0.04]',
                )}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="text-[0.9375rem] font-medium">
                    {PHASE_LABEL[group.phase]}
                    {current && (
                      <span className="ml-2 text-[0.75rem] font-normal text-primary">
                        you are here
                      </span>
                    )}
                  </p>
                  <p className="stat text-[0.75rem] text-muted-foreground">
                    DAYS {first}–{last}
                  </p>
                </div>
                <p className="mt-2 text-[0.875rem] leading-relaxed text-muted-foreground">
                  {PHASE_PURPOSE[group.phase]}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---- Every day -------------------------------------------------- */}
      <section className="mt-12">
        <h2 className="display text-[1.375rem]">Every day, start to finish.</h2>
        <p className="mt-3 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {complete
            ? 'Nothing here is hidden from you. Days unlock one at a time so you cannot work ahead and burn out, but you can always see exactly what is coming.'
            : 'Every day already has its title and its place in the sprint. The ones still being written are filling in as you read, and they appear here the moment they land.'}
        </p>

        <div className="mt-7 space-y-9">
          {groups.map((group) => (
            <div key={`days-${group.phase}`}>
              <p className="eyebrow">{PHASE_LABEL[group.phase]}</p>
              <ol className="mt-3 divide-y border-y">
                {group.days.map((day) => {
                  const task = day.task;
                  const reachable = task !== null && task.status !== TaskStatus.LOCKED;
                  const done =
                    task?.status === TaskStatus.COMPLETED ||
                    task?.status === TaskStatus.OVERRIDDEN;

                  const row = (
                    <div className="flex items-baseline gap-4 py-3">
                      <span
                        className={cn(
                          'stat w-8 shrink-0 text-[0.75rem]',
                          done ? 'text-primary' : 'text-muted-foreground',
                          !task && 'opacity-50',
                        )}
                      >
                        {String(day.dayNumber).padStart(2, '0')}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block text-[0.9375rem] leading-snug',
                            task?.status === TaskStatus.MISSED &&
                              'text-muted-foreground line-through',
                            !task && 'text-muted-foreground',
                          )}
                        >
                          {stripMarkdown(day.title)}
                        </span>

                        {task ? (
                          <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">
                            {stripMarkdown(task.deliverable)}
                            {/*
                              The edges, on the overview rather than only on
                              the day itself. Reading the plan top to bottom
                              without them is reading a list; with them it is
                              visibly a chain, which is the thing that makes
                              "why is this here" answerable at a glance.
                            */}
                            {task.dependsOn.length > 0 && (
                              <span className="ml-2 whitespace-nowrap font-mono text-[0.6875rem] uppercase tracking-[0.08em] opacity-70">
                                needs {task.dependsOn.map((d) => String(d).padStart(2, '0')).join(', ')}
                              </span>
                            )}
                          </span>
                        ) : (
                          /*
                            The title is real; only the detail is pending. Saying
                            "writing the steps" rather than "generating" keeps the
                            promise specific - what arrives is the instructions and
                            the deliverable, not the day itself.
                          */
                          <span className="mt-1 flex items-center gap-2">
                            <span className="shimmer h-1.5 w-24 rounded-full" aria-hidden />
                            <span className="text-[0.8125rem] text-muted-foreground">
                              writing the steps
                            </span>
                          </span>
                        )}
                      </span>

                      <span className="stat shrink-0 text-[0.75rem] text-muted-foreground">
                        {task ? `${task.estimatedHours}h` : '—'}
                      </span>
                    </div>
                  );

                  return (
                    <li key={day.dayNumber}>
                      {reachable ? (
                        <Link
                          href={`/sprint/day/${day.dayNumber}`}
                          className="block transition-colors hover:bg-muted/40"
                        >
                          {row}
                        </Link>
                      ) : (
                        row
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* ---- Where it came from ----------------------------------------- */}
      {idea && (
        <section className="mt-12 border-t pt-8">
          <h2 className="display text-[1.375rem]">Where this idea came from.</h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
            {idea.sourceUrl ? (
              <>
                Found on{' '}
                <a
                  href={idea.sourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {idea.source}
                </a>
                .
              </>
            ) : (
              <>{idea.source}.</>
            )}{' '}
            Ideas are researched automatically from public sources and are not individually
            checked by a person.
          </p>

          {idea.attemptCount > 0 && (
            <p className="mt-3 text-[0.9375rem] text-muted-foreground">
              <span className="tabular-nums text-foreground">{idea.attemptCount}</span>{' '}
              {idea.attemptCount === 1 ? 'person has' : 'people have'} started this.{' '}
              <span className="tabular-nums text-foreground">{idea.quitCount}</span> stopped
              before the end.
            </p>
          )}

          {idea.requiredSkills.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {idea.requiredSkills.map((skill) => (
                <li
                  key={skill}
                  className="rounded-md bg-muted px-2 py-0.5 font-mono text-[0.6875rem] text-muted-foreground"
                >
                  {skill}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

const PACE_LABEL: Record<string, string> = {
  SLOW: 'Slow · 1-2 hrs/day',
  MODERATE: 'Moderate · 3-4 hrs/day',
  FAST: 'Fast · 5+ hrs/day',
  AI_RECOMMENDED: 'Chosen for you',
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1.5 text-[0.9375rem] leading-snug">{value}</dd>
    </div>
  );
}
