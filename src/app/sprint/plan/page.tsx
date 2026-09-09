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
import { Button } from '@/components/ui/button';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  FileCheck2,
  Flag,
  Flame,
  Layers,
  Lock,
  Sparkles,
  Target,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your plan',
  robots: { index: false, follow: false },
};

const PHASE_CONFIG: Record<
  Phase,
  { label: string; icon: typeof Sparkles; badge: string; border: string; bg: string; subtitle: string }
> = {
  HONEYMOON: {
    label: 'Honeymoon',
    icon: Sparkles,
    badge: 'bg-primary/10 text-primary border-primary/20',
    border: 'border-primary/40',
    bg: 'bg-primary/[0.04]',
    subtitle: 'Momentum & habit',
  },
  BUILDING: {
    label: 'Building',
    icon: Layers,
    badge: 'bg-ochre/15 text-ochre border-ochre/30',
    border: 'border-ochre/40',
    bg: 'bg-ochre/[0.04]',
    subtitle: 'Real execution',
  },
  GRIND: {
    label: 'The Grind',
    icon: Flame,
    badge: 'bg-clay/15 text-clay border-clay/30',
    border: 'border-clay/40',
    bg: 'bg-clay/[0.04]',
    subtitle: 'Deepest work',
  },
  FINISH_LINE: {
    label: 'The Finish Line',
    icon: Flag,
    badge: 'bg-moss/15 text-moss border-moss/30',
    border: 'border-moss/40',
    bg: 'bg-moss/[0.04]',
    subtitle: 'Acquisition & launch',
  },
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

  const phaseProgress = groups.map((group) => {
    const first = group.days[0]!.dayNumber;
    const last = group.days[group.days.length - 1]!.dayNumber;
    const count = group.days.length;
    const isCurrent = sprint.currentPhase === group.phase;
    const config = PHASE_CONFIG[group.phase] ?? PHASE_CONFIG.HONEYMOON;
    return {
      phase: group.phase,
      first,
      last,
      count,
      isCurrent,
      config,
    };
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* ---- Page Header ---- */}
      <header className="mb-10 pb-8 border-b border-border/70">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-mono font-medium text-primary">
              <Sparkles className="size-3.5" />
              Complete Sprint Plan
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-3 py-1 text-xs font-mono text-muted-foreground">
              {sprint.totalDuration} Days Total
            </span>
          </div>

          <Button variant="ghost" size="sm" asChild className="gap-1.5 text-xs font-mono">
            <Link href="/dashboard">
              <ArrowLeft className="size-3.5" />
              Back to today
            </Link>
          </Button>
        </div>

        <h1 className="mt-4 text-[clamp(2rem,4.5vw,3rem)] font-serif font-normal tracking-tight text-foreground leading-[1.15]">
          {idea?.name ?? sprint.ideaText ?? 'Your sprint'}
        </h1>

        {idea?.description && (
          <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted-foreground max-w-3xl">
            {idea.description}
          </p>
        )}

        {!complete && (
          <div className="mt-6 max-w-2xl">
            <PlanProgress done={written} total={total} />
          </div>
        )}
      </header>

      {/* ---- 2-Column Responsive Layout ---- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 lg:gap-10 xl:gap-12 items-start">
        {/* ================= LEFT MAIN COLUMN ================= */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-10 min-w-0">
          {/* ---- What counts as finished --------------------------------- */}
          <div className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-6 sm:p-7 shadow-sm relative overflow-hidden">
            <div className="flex items-center gap-2 text-primary font-mono text-xs uppercase tracking-wider font-semibold">
              <Target className="size-4" />
              What counts as finished
            </div>
            <p className="mt-3 text-lg sm:text-xl font-serif text-foreground leading-relaxed">
              {sprint.commitment}
            </p>
            <p className="mt-3 text-xs text-muted-foreground">
              Defined when the sprint started. Settled only when verified by tangible deliverable proof.
            </p>
          </div>

          {/* ---- Why it is shaped this way ---------------------------------- */}
          {sprint.plan.rationale && (
            <section className="rounded-2xl border border-border/70 bg-card p-6 sm:p-7 shadow-sm">
              <div className="flex items-center gap-2 text-muted-foreground font-mono text-xs uppercase tracking-wider">
                <Sparkles className="size-3.5 text-primary" />
                Plan Architecture
              </div>
              <h2 className="mt-2 text-2xl font-serif font-normal tracking-tight text-foreground">
                Why this many days.
              </h2>
              <p className="mt-4 text-[0.9375rem] sm:text-[1rem] leading-relaxed text-muted-foreground">
                {sprint.plan.rationale}
              </p>
            </section>
          )}

          {/* ---- The four phases -------------------------------------------- */}
          <section className="rounded-2xl border border-border/70 bg-card p-6 sm:p-7 shadow-sm">
            <div className="flex items-center gap-2 text-muted-foreground font-mono text-xs uppercase tracking-wider">
              <Layers className="size-3.5 text-primary" />
              Sprint Progression
            </div>
            <h2 className="mt-2 text-2xl font-serif font-normal tracking-tight text-foreground">
              How it gets harder.
            </h2>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
              The sprint is deliberately not flat. Each phase changes how much a day asks of you and
              how strictly the proof is checked.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {groups.map((group) => {
                const first = group.days[0]!.dayNumber;
                const last = group.days[group.days.length - 1]!.dayNumber;
                const current = sprint.currentPhase === group.phase;
                const config = PHASE_CONFIG[group.phase] ?? PHASE_CONFIG.HONEYMOON;
                const PhaseIcon = config.icon;

                return (
                  <div
                    key={group.phase}
                    className={cn(
                      'rounded-xl border p-5 transition-all flex flex-col justify-between',
                      current
                        ? 'border-primary bg-primary/[0.04] shadow-sm'
                        : 'border-border/70 bg-muted/20 hover:bg-muted/40',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-mono font-medium',
                            config.badge,
                          )}
                        >
                          <PhaseIcon className="size-3" />
                          {config.label}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">
                          DAYS {first}–{last}
                        </span>
                      </div>

                      {current && (
                        <span className="mt-2 inline-block rounded-md bg-primary/15 px-2 py-0.5 font-mono text-[0.6875rem] font-medium text-primary">
                          You are currently here
                        </span>
                      )}

                      <p className="mt-3 text-[0.875rem] leading-relaxed text-muted-foreground">
                        {PHASE_PURPOSE[group.phase]}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ---- Every day, start to finish --------------------------------- */}
          <section className="rounded-2xl border border-border/70 bg-card p-6 sm:p-7 shadow-sm">
            <div className="flex items-center gap-2 text-muted-foreground font-mono text-xs uppercase tracking-wider">
              <Calendar className="size-3.5 text-primary" />
              Daily Execution Sequence
            </div>
            <h2 className="mt-2 text-2xl font-serif font-normal tracking-tight text-foreground">
              Every day, start to finish.
            </h2>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
              {complete
                ? 'Nothing here is hidden from you. Days unlock one at a time so you cannot work ahead and burn out, but you can always inspect exactly what is coming.'
                : 'Every day already has its title and its place in the sprint. The ones still being written are filling in as you read, and they appear here the moment they land.'}
            </p>

            <div className="mt-8 space-y-8">
              {groups.map((group) => {
                const config = PHASE_CONFIG[group.phase] ?? PHASE_CONFIG.HONEYMOON;
                const PhaseIcon = config.icon;
                const first = group.days[0]!.dayNumber;
                const last = group.days[group.days.length - 1]!.dayNumber;

                return (
                  <div
                    key={`days-${group.phase}`}
                    id={`phase-${group.phase.toLowerCase()}`}
                    className="scroll-mt-24 rounded-xl border border-border/60 bg-card/60 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                      <div className="flex items-center gap-2">
                        <PhaseIcon className="size-4 text-primary" />
                        <h3 className="text-sm font-semibold uppercase tracking-wider font-mono text-foreground">
                          {config.label}
                        </h3>
                        {sprint.currentPhase === group.phase && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[0.6875rem] font-medium text-primary">
                            Active
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs text-muted-foreground">
                        DAYS {first}–{last} · {group.days.length} days
                      </span>
                    </div>

                    <ol className="divide-y divide-border/60">
                      {group.days.map((day) => {
                        const task = day.task;
                        const reachable = task !== null && task.status !== TaskStatus.LOCKED;
                        const done =
                          task?.status === TaskStatus.COMPLETED ||
                          task?.status === TaskStatus.OVERRIDDEN;

                        const row = (
                          <div className="flex items-baseline gap-3.5 py-3.5 px-2 rounded-lg transition-colors">
                            <span
                              className={cn(
                                'font-mono w-7 shrink-0 text-xs font-semibold tabular-nums',
                                done ? 'text-primary' : 'text-muted-foreground',
                                !task && 'opacity-50',
                              )}
                            >
                              {String(day.dayNumber).padStart(2, '0')}
                            </span>

                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  'block text-[0.9375rem] font-medium leading-snug',
                                  task?.status === TaskStatus.MISSED &&
                                    'text-muted-foreground line-through',
                                  !task && 'text-muted-foreground',
                                )}
                              >
                                {stripMarkdown(day.title)}
                              </span>

                              {task ? (
                                <span className="mt-1 block text-[0.8125rem] text-muted-foreground leading-relaxed">
                                  {stripMarkdown(task.deliverable)}
                                  {task.dependsOn.length > 0 && (
                                    <span className="ml-2 inline-block whitespace-nowrap font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground/80 bg-muted/60 px-1.5 py-0.5 rounded">
                                      needs {task.dependsOn.map((d) => String(d).padStart(2, '0')).join(', ')}
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span className="mt-1 flex items-center gap-2">
                                  <span className="shimmer h-1.5 w-24 rounded-full" aria-hidden />
                                  <span className="text-[0.8125rem] text-muted-foreground font-mono">
                                    writing the steps
                                  </span>
                                </span>
                              )}
                            </span>

                            <div className="flex items-center gap-2 shrink-0">
                              {done && (
                                <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                              )}
                              <span className="font-mono text-xs text-muted-foreground">
                                {task ? `${task.estimatedHours}h` : '-'}
                              </span>
                              {reachable && (
                                <ArrowRight className="size-3 text-muted-foreground/60 shrink-0" />
                              )}
                            </div>
                          </div>
                        );

                        return (
                          <li key={day.dayNumber}>
                            {reachable ? (
                              <Link
                                href={`/sprint/day/${day.dayNumber}`}
                                className="block transition-colors hover:bg-muted/40 rounded-lg"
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
                );
              })}
            </div>
          </section>

          {/* ---- Where it came from ----------------------------------------- */}
          {idea && (
            <section className="rounded-2xl border border-border/70 bg-card p-6 sm:p-7 shadow-sm">
              <div className="flex items-center gap-2 text-muted-foreground font-mono text-xs uppercase tracking-wider">
                <ExternalLink className="size-3.5 text-primary" />
                Idea Provenance
              </div>
              <h2 className="mt-2 text-2xl font-serif font-normal tracking-tight text-foreground">
                Where this idea came from.
              </h2>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
                {idea.sourceUrl ? (
                  <>
                    Found on{' '}
                    <a
                      href={idea.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline underline-offset-4 text-foreground hover:text-primary transition-colors"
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
                  <span className="tabular-nums font-semibold text-foreground">{idea.attemptCount}</span>{' '}
                  {idea.attemptCount === 1 ? 'person has' : 'people have'} started this.{' '}
                  <span className="tabular-nums font-semibold text-foreground">{idea.quitCount}</span> stopped
                  before the end.
                </p>
              )}

              {idea.requiredSkills.length > 0 && (
                <div className="mt-4 pt-4 border-t border-border/60">
                  <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground mb-2">
                    Required Capabilities
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {idea.requiredSkills.map((skill) => (
                      <li
                        key={skill}
                        className="rounded-md border border-border/70 bg-muted/60 px-2.5 py-1 font-mono text-[0.6875rem] text-foreground"
                      >
                        {skill}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>

        {/* ================= RIGHT STICKY SIDEBAR ================= */}
        <aside className="lg:col-span-5 xl:col-span-4 space-y-6 lg:sticky lg:top-20">
          {/* Card 1: Sprint Blueprint Specifications */}
          <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-border/70">
              <div className="flex items-center gap-2">
                <FileCheck2 className="size-4 text-primary" />
                <h2 className="font-mono text-xs uppercase tracking-wider font-semibold text-foreground">
                  Sprint Blueprint
                </h2>
              </div>
              <span className="font-mono text-xs text-muted-foreground">
                {sprint.status === SprintStatus.ACTIVE ? 'Active' : 'Paused'}
              </span>
            </div>

            <div className="mt-5">
              <Button asChild className="w-full gap-2 font-mono text-xs font-semibold shadow-sm" size="lg">
                <Link href="/dashboard">
                  Back to Today&apos;s Task
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>

            {/* Spec facts grid */}
            <div className="mt-6 grid grid-cols-2 gap-2.5 text-left">
              <SpecItem
                icon={Calendar}
                label="Duration"
                value={`${sprint.totalDuration} days`}
              />
              <SpecItem
                icon={Clock}
                label="Pace"
                value={PACE_LABEL[sprint.plan.pace] ?? sprint.plan.pace}
              />
              <SpecItem
                icon={Clock}
                label="Total Effort"
                value={complete ? `~${Math.round(totalHours)}h` : `~${Math.round(totalHours)}h so far`}
              />
              <SpecItem
                icon={Calendar}
                label="Target Finish"
                value={
                  sprint.endDate
                    ? sprint.endDate.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
                    : '-'
                }
              />
              {idea && (
                <>
                  <SpecItem
                    label="First Revenue"
                    value={TTFD_LABEL[idea.timeToFirstDollar] ?? idea.timeToFirstDollar}
                  />
                  <SpecItem
                    label="Upfront Cost"
                    value={COST_LABEL[idea.upfrontCost] ?? idea.upfrontCost}
                  />
                  <SpecItem
                    label="Difficulty"
                    value={DIFFICULTY_LABEL[idea.difficulty] ?? idea.difficulty}
                  />
                  <SpecItem
                    label="Category"
                    value={CATEGORY_LABEL[idea.category] ?? idea.category}
                  />
                </>
              )}
            </div>

            {/* Phase distribution overview */}
            <div className="mt-6 pt-5 border-t border-border/70">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground mb-2">
                <span className="uppercase tracking-wider">Phase Distribution</span>
                <span>{sprint.totalDuration} days</span>
              </div>

              {/* Segmented bar */}
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                {phaseProgress.map(({ phase, count }) => {
                  const widthPercent = (count / sprint.totalDuration) * 100;
                  const colorClass =
                    phase === Phase.HONEYMOON
                      ? 'bg-primary'
                      : phase === Phase.BUILDING
                        ? 'bg-ochre'
                        : phase === Phase.GRIND
                          ? 'bg-clay'
                          : 'bg-moss';
                  return (
                    <div
                      key={phase}
                      style={{ width: `${widthPercent}%` }}
                      className={cn('h-full', colorClass)}
                      title={`${PHASE_LABEL[phase]}: ${count} days`}
                    />
                  );
                })}
              </div>

              {/* Quick phase jump links */}
              <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[0.6875rem]">
                {phaseProgress.map(({ phase, first, last, isCurrent }) => (
                  <a
                    key={phase}
                    href={`#phase-${phase.toLowerCase()}`}
                    className={cn(
                      'flex items-center justify-between p-1.5 rounded border transition-colors hover:bg-muted/50',
                      isCurrent
                        ? 'border-primary/40 bg-primary/[0.04] text-primary font-semibold'
                        : 'border-border/60 text-muted-foreground',
                    )}
                  >
                    <span>{PHASE_LABEL[phase]}</span>
                    <span>{first}-{last}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Card 2: The Commitment Architect */}
          <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2 text-foreground font-mono text-xs uppercase tracking-wider font-semibold pb-3 border-b border-border/70">
              <Cpu className="size-4 text-primary" />
              The Commitment Architect
            </div>

            <div className="mt-4 space-y-3 text-[0.875rem] leading-relaxed text-muted-foreground">
              <p>
                Given your idea, your deadline, and the daily time you committed to, the architect
                works out what the finished thing actually is, what must exist before what, and where
                each day&apos;s work stops.
              </p>
              <p>
                For every day it writes what done looks like and what proof would settle it — which
                is why days are verified by proof rather than vague opinion.
              </p>
              <p className="pt-2 border-t border-border/60 text-xs font-mono text-foreground/80">
                It does not abandon the plan. If you stall, it analyzes what happened, measures real
                hours spent, and dynamically rebuilds the days that remain.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

const PACE_LABEL: Record<string, string> = {
  SLOW: 'Slow · 1-2h/d',
  MODERATE: 'Moderate · 3-4h/d',
  FAST: 'Fast · 5+h/d',
  AI_RECOMMENDED: 'Chosen for you',
};

function SpecItem({
  icon: Icon,
  label,
  value,
}: {
  icon?: typeof Clock;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        {Icon && <Icon className="size-3 opacity-70" />}
        <span className="font-mono text-[0.6875rem] uppercase tracking-wider truncate">{label}</span>
      </div>
      <p className="mt-1 text-[0.875rem] font-medium text-foreground truncate" title={value}>
        {value}
      </p>
    </div>
  );
}

