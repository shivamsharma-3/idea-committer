import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BanStatus, Phase, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { StallPanel } from '@/components/stall-panel';
import { getCurrentUser } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import {
  BAN_DAYS,
  MAX_PAUSE_DAYS,
  MAX_PAUSES,
  MAX_SKIPS,
  PHASE_LABEL,
  quitLabelFor,
  rulesFor,
  SERIOUSNESS,
} from '@/lib/phases';
import { summarise } from '@/lib/sprint';
import { SprintBoard } from '@/components/sprint-board';
import { Prose } from '@/components/prose';
import { formatMinuteLabel } from '@/lib/time';
import { cn } from '@/lib/utils';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  Flag,
  Flame,
  Layers,
  Map,
  PauseCircle,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your sprint',
  robots: { index: false, follow: false },
};

const LIVE: SprintStatus[] = [SprintStatus.ACTIVE, SprintStatus.PAUSED];
const OPEN: TaskStatus[] = [TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS, TaskStatus.DISPUTED];
const ENDED: SprintStatus[] = [
  SprintStatus.COMPLETED,
  SprintStatus.INCOMPLETE,
  SprintStatus.FAILED,
  SprintStatus.QUIT,
];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ restored?: string }>;
}) {
  const restored = (await searchParams).restored === '1';
  const user = await getCurrentUser();
  if (!user) redirect('/register');

  const [sprint, draft, finished] = await Promise.all([
    prisma.sprint.findFirst({
      where: { userId: user.id, status: { in: LIVE } },
      orderBy: { createdAt: 'desc' },
      include: {
        plan: true,
        idea: { select: { name: true, category: true, difficulty: true } },
        _count: { select: { tasks: true } },
      },
    }),
    prisma.sprint.findFirst({
      where: { userId: user.id, status: SprintStatus.SETUP },
      orderBy: { createdAt: 'desc' },
    }),
    // The most recent sprint that ended, whichever way it ended. Without this
    // a finished sprint left LIVE, fell through every branch, and landed on
    // "No sprint running" - the product's answer to thirty days of proven work
    // being to offer you a different idea.
    prisma.sprint.findFirst({
      where: { userId: user.id, status: { in: ENDED } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, commitment: true },
    }),
  ]);

  // ---- Screen 18: banned ---------------------------------------------------
  if (user.banStatus === BanStatus.BANNED && user.banLiftDate) {
    const daysLeft = Math.max(
      0,
      Math.ceil((user.banLiftDate.getTime() - Date.now()) / 86_400_000),
    );

    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">Your sprint ended early.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          You cannot start a new sprint until{' '}
          {user.banLiftDate.toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          .
        </p>
        <p className="stat mt-8 text-[5rem] leading-none">{daysLeft}</p>
        <p className="mt-1 text-[0.875rem] text-muted-foreground">
          {daysLeft === 1 ? 'day remaining' : 'days remaining'}
        </p>

        <div className="mt-12 border-t pt-8">
          <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
            You can still browse the idea library and read the wall while you wait.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button variant="outline" asChild>
              <Link href="/ideas">Browse ideas</Link>
            </Button>
            <Button variant="quiet" asChild>
              <Link href="/wall">The wall</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ---- Setup started but never launched ------------------------------------
  if (!sprint && draft) {
    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">You stopped partway through setup.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Your answers are saved. You left off at step {draft.setupStep} of 5.
        </p>
        <Button className="mt-8" asChild>
          <Link href="/setup">Pick up where you left off</Link>
        </Button>
      </div>
    );
  }

  // ---- Nothing running -----------------------------------------------------
  if (!sprint) {
    const ended = finished
      ? ENDED_COPY[finished.status] ?? ENDED_COPY.default
      : null;

    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">
          {ended ? ended.title : 'No sprint running.'}
        </h1>
        <p className="mt-4 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {ended
            ? ended.body
            : 'Pick something to build and we will turn it into a day-by-day plan.'}
        </p>

        {finished && (
          <div className="mt-8 border-l-2 border-primary bg-muted/40 p-4">
            <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
              What you committed to
            </p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{finished.commitment}</p>
          </div>
        )}

        <div className="mt-8 flex flex-wrap gap-3">
          {finished && (
            <Button asChild>
              <Link href={`/sprint/summary/${finished.id}`}>See what you did</Link>
            </Button>
          )}
          <Button variant={finished ? 'outline' : 'default'} asChild>
            <Link href="/begin">{finished ? 'Start something else' : 'Start something'}</Link>
          </Button>
        </div>
      </div>
    );
  }

  // ---- Launched, plan not finished yet -------------------------------------
  // `currentDay > 0` is the marker that a plan is fully written. A plan row
  // exists from the moment its outline lands, with tasks arriving in batches
  // after it, so `sprint.plan` alone would let someone into a dashboard whose
  // day 1 does not exist yet.
  if (!sprint.plan || sprint.currentDay < 1) {
    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">Your plan is not built yet.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Your sprint is set up and waiting on its execution plan.
        </p>
        <div className="mt-8 border-l-2 border-primary bg-muted/40 p-4">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Your commitment
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{sprint.commitment}</p>
        </div>
        <Button className="mt-8" asChild>
          <Link href={sprint.plan ? '/sprint/plan' : '/sprint/pace'}>
            {sprint.plan ? 'Watch your plan being written' : 'Choose your pace and generate the plan'}
          </Link>
        </Button>
      </div>
    );
  }

  // ---- Running -------------------------------------------------------------
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
    select: {
      dayNumber: true,
      taskTitle: true,
      taskDescription: true,
      deliverable: true,
      estimatedHours: true,
      proofKind: true,
      status: true,
      dueAt: true,
    },
  });

  const progress = summarise(tasks);
  const pausesUsed = await prisma.analyticsEvent.count({
    where: { sprintId: sprint.id, name: 'sprint_paused' },
  });
  const today = tasks.find((task) => OPEN.includes(task.status)) ?? null;
  const rules = rulesFor(sprint.currentPhase);
  const daysRemaining = Math.max(0, sprint.totalDuration - sprint.currentDay);

  const phaseConfig = PHASE_CONFIG[sprint.currentPhase] ?? PHASE_CONFIG.HONEYMOON;
  const PhaseIcon = phaseConfig.icon;

  // Split title and commitment cleanly so a 300-char commitment doesn't become an overwhelming 6-line giant H1
  const libraryName = sprint.idea?.name ?? null;
  let title = libraryName;
  let summary: string | null = sprint.commitment;

  if (!title) {
    const firstPeriod = sprint.commitment.indexOf('.');
    if (firstPeriod > 0 && firstPeriod <= 80) {
      title = sprint.commitment.slice(0, firstPeriod).trim();
      summary = sprint.commitment.slice(firstPeriod + 1).trim() || null;
    } else {
      title =
        sprint.commitment.length > 60
          ? `${sprint.commitment.slice(0, 57)}…`
          : sprint.commitment;
      summary = sprint.commitment.length > 60 ? sprint.commitment : null;
    }
  } else if (libraryName && sprint.commitment.toLowerCase().startsWith(libraryName.toLowerCase())) {
    const stripped = sprint.commitment
      .slice(libraryName.length)
      .replace(/^[:.\s-]+/, '')
      .trim();
    if (stripped) {
      summary = stripped;
    }
  }

  const percentDone =
    sprint.totalDuration > 0
      ? Math.round((progress.completed / sprint.totalDuration) * 100)
      : 0;

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-10 sm:px-6 sm:py-14">
      {restored && (
        <p className="mb-8 rounded-xl border-l-2 border-primary bg-primary/[0.04] p-4 text-[0.9375rem] leading-relaxed">
          Your sprint is back exactly as it was. Nothing was lost.
        </p>
      )}

      {/* ================= HERO / SPRINT TITLE & COMMITMENT ================= */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Phase pill */}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono font-medium',
                phaseConfig.badge,
              )}
            >
              <PhaseIcon className="size-3.5" />
              {phaseConfig.label}
              <span className="opacity-40">·</span>
              <span className="text-[0.6875rem] opacity-80">{phaseConfig.subtitle}</span>
            </span>

            {/* Intensity / Privacy pill */}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">
              {sprint.intensityLevel === 'PRIVATE' ? (
                <>
                  <Shield className="size-3 text-muted-foreground" /> Private
                </>
              ) : (
                <>
                  <Users className="size-3 text-primary" /> {sprint.intensityLevel.toLowerCase()}
                </>
              )}
            </span>
          </div>

          <Link
            href="/sprint/plan"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <Map className="size-3.5" />
            Full Plan &amp; Logic &rarr;
          </Link>
        </div>

        {/* Project Title */}
        <div>
          <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] font-serif font-normal tracking-tight text-foreground leading-[1.15]">
            {title}
          </h1>

          {/* Project Summary / Commitment Description */}
          {summary && (
            <p className="mt-3 max-w-[65ch] text-[0.9375rem] sm:text-[1rem] leading-relaxed text-muted-foreground">
              {summary}
            </p>
          )}
        </div>
      </div>

      {/* ================= SPRINT PROGRESS TRACKER ================= */}
      <div className="mt-8 rounded-2xl border border-border/70 bg-card p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono mb-3">
          <span className="uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-2">
            <Clock className="size-3.5 text-primary" />
            Sprint Trajectory
          </span>
          <span className="text-foreground">
            <span className="font-bold text-primary tabular-nums">{progress.completed}</span> of{' '}
            <span className="tabular-nums">{sprint.totalDuration}</span> days verified{' '}
            <span className="text-muted-foreground">({percentDone}%)</span>
          </span>
        </div>

        {/* Progress Bar */}
        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary/80 via-primary to-primary transition-all duration-500 ease-out"
            style={{ width: `${Math.max(percentDone, 2)}%` }}
          />
        </div>

        {/* Phase milestone ticks */}
        <div className="mt-3 flex items-center justify-between text-[0.6875rem] font-mono text-muted-foreground">
          <span>Day 1 (Honeymoon)</span>
          <span>Day {Math.max(2, Math.ceil(sprint.totalDuration * 0.25))} (Building)</span>
          <span>Day {Math.max(3, Math.ceil(sprint.totalDuration * 0.75))} (Grind)</span>
          <span>Day {sprint.totalDuration} (Finish Line)</span>
        </div>
      </div>

      {/* ================= 4-CARD QUICK METRICS STRIP ================= */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border/80 bg-card/80 p-4 transition-all hover:bg-card shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider font-medium text-foreground/70">Current Day</span>
            <Calendar className="size-4 text-primary" />
          </div>
          <p className="stat mt-2 text-2xl font-bold text-foreground">
            Day {sprint.currentDay}
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-medium">
            {daysRemaining === 0 ? 'Final day' : `${daysRemaining} days remaining`}
          </p>
        </div>

        <div className="rounded-xl border border-border/80 bg-card/80 p-4 transition-all hover:bg-card shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider font-medium text-foreground/70">Deliverables</span>
            <CheckCircle2 className="size-4 text-primary" />
          </div>
          <p className="stat mt-2 text-2xl font-bold text-foreground">
            {progress.completed}
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-medium">
            {progress.missed > 0 ? `${progress.missed} missed days` : '0 missed days'}
          </p>
        </div>

        <div className="rounded-xl border border-border/80 bg-card/80 p-4 transition-all hover:bg-card shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider font-medium text-foreground/70">Skips Available</span>
            <ShieldAlert className="size-4 text-ochre" />
          </div>
          <p className="stat mt-2 text-2xl font-bold text-foreground">
            {Math.max(0, MAX_SKIPS - sprint.skipsUsed)}
            <span className="text-sm font-normal text-muted-foreground">/{MAX_SKIPS}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-medium">
            {sprint.skipsUsed === 0 ? 'None used' : `${sprint.skipsUsed} of ${MAX_SKIPS} used`}
          </p>
        </div>

        <div className="rounded-xl border border-border/80 bg-card/80 p-4 transition-all hover:bg-card shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider font-medium text-foreground/70">Daily Check-in</span>
            <Clock className="size-4 text-muted-foreground" />
          </div>
          <p className="stat mt-2 text-xl font-bold text-foreground">
            {formatMinuteLabel(sprint.checkinMinute)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-medium truncate" title={sprint.timezone}>
            {sprint.dailyMinutes ? `${sprint.dailyMinutes}m daily budget` : sprint.timezone.replace(/_/g, ' ')}
          </p>
        </div>
      </div>

      {/*
        A review used to be a notice: N days missed, nothing decided, good
        luck. That is accurate and gives the person nothing to do except the
        thing they have already demonstrated they cannot do this week.
        Now it asks what happened, and the answer rebuilds the plan.
      */}
      {sprint.reviewOpenedAt && <StallPanel missedDays={sprint.consecutiveMisses} />}

      {sprint.restructuredAt && !sprint.reviewOpenedAt && (
        <p className="mt-6 text-[0.875rem] leading-relaxed text-muted-foreground">
          This plan was rebuilt on{' '}
          {sprint.restructuredAt.toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'long',
          })}{' '}
          around what you said had gone wrong.
        </p>
      )}

      {/* ================= TODAY'S DELIVERABLE / TASK ================= */}
      {sprint.status === SprintStatus.PAUSED ? (
        <section className="mt-8 rounded-2xl border border-primary/30 bg-primary/[0.03] p-6 sm:p-7 relative overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider font-semibold text-primary">
            <PauseCircle className="size-4" />
            Sprint Paused
          </div>
          <h2 className="display-lower mt-2 text-2xl sm:text-[1.75rem] leading-snug">
            The clock is stopped.
          </h2>
          <p className="mt-2.5 max-w-[56ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            No tasks, no emails and no missed days while paused. Start again whenever you are
            ready at the bottom of this page.
          </p>
        </section>
      ) : today ? (
        <section className="mt-8 rounded-2xl border-2 border-primary/30 bg-card p-6 sm:p-8 relative overflow-hidden shadow-md transition-all hover:border-primary/50">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary/30 via-primary to-primary/30" />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3.5 py-1 text-xs font-mono font-semibold uppercase tracking-wider text-primary">
              <span className="size-2 rounded-full bg-primary animate-pulse" />
              Day {today.dayNumber} · Today&apos;s Deliverable
            </div>

            <div className="flex items-center gap-2 text-xs font-mono">
              {today.estimatedHours && (
                <span className="rounded-md border border-border/80 bg-muted/60 px-2.5 py-1 text-foreground/75 font-medium">
                  ~{today.estimatedHours}h est.
                </span>
              )}
              <span className="rounded-md border border-border/80 bg-muted/60 px-2.5 py-1 text-foreground/75 font-medium">
                Due at {formatMinuteLabel(sprint.checkinMinute)}
              </span>
            </div>
          </div>

          <h2 className="mt-4 text-xl sm:text-2xl font-semibold tracking-tight text-foreground leading-snug">
            {today.taskTitle}
          </h2>

          {today.taskDescription && today.taskDescription !== today.taskTitle && (
            <div className="mt-3.5 max-w-3xl">
              <Prose text={today.taskDescription} />
            </div>
          )}

          {today.deliverable && (
            <div className="mt-5 rounded-xl border-l-2 border-primary bg-primary/[0.04] p-4 text-[0.9375rem]">
              <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                <FileCheck2 className="size-3.5" />
                What &ldquo;done&rdquo; looks like
              </p>
              <p className="mt-1 text-foreground leading-relaxed">
                {today.deliverable}
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-4 pt-1">
            <Button size="lg" className="shadow-glow group" asChild>
              <Link href={`/sprint/day/${today.dayNumber}`}>
                Open today&apos;s task
                <ArrowRight className="size-4 ml-2 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </Button>
            <Link
              href="/sprint/plan"
              className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              View in roadmap <ArrowRight className="size-3" />
            </Link>
          </div>
        </section>
      ) : (
        <section className="mt-8 rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
          <div className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-mono font-medium uppercase tracking-wider text-muted-foreground">
            <CheckCircle2 className="size-3.5 text-primary" />
            All tasks clear
          </div>
          <h2 className="mt-3 text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
            Nothing open right now.
          </h2>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
            The next day unlocks at your check-in time ({formatMinuteLabel(sprint.checkinMinute)}).
          </p>
        </section>
      )}

      {/* ================= ROADMAP & SPRINT BOARD ================= */}
      <SprintBoard
        paused={sprint.status === SprintStatus.PAUSED}
        canPause={pausesUsed < MAX_PAUSES}
        maxPauseDays={MAX_PAUSE_DAYS}
        banDays={SERIOUSNESS[sprint.seriousness].bindsToBan ? BAN_DAYS : null}
        currentDay={sprint.currentDay}
        quitLabel={quitLabelFor(sprint.currentPhase, daysRemaining)}
        undoWindowHours={rules.undoWindowHours}
        days={tasks.map((task) => ({
          dayNumber: task.dayNumber,
          title: task.taskTitle,
          status: task.status,
          dueAt: task.dueAt ? task.dueAt.toISOString() : null,
        }))}
      />
    </div>
  );
}

const PHASE_CONFIG: Record<
  Phase,
  { label: string; icon: typeof Sparkles; badge: string; subtitle: string }
> = {
  HONEYMOON: {
    label: 'Honeymoon',
    icon: Sparkles,
    badge: 'bg-primary/10 text-primary border-primary/20',
    subtitle: 'Momentum & habit',
  },
  BUILDING: {
    label: 'Building',
    icon: Layers,
    badge: 'bg-ochre/15 text-ochre border-ochre/30',
    subtitle: 'Real execution',
  },
  GRIND: {
    label: 'The Grind',
    icon: Flame,
    badge: 'bg-clay/15 text-clay border-clay/30',
    subtitle: 'Deepest work',
  },
  FINISH_LINE: {
    label: 'The Finish Line',
    icon: Flag,
    badge: 'bg-moss/15 text-moss border-moss/30',
    subtitle: 'Acquisition & launch',
  },
};

const ENDED_COPY: Record<string, { title: string; body: string }> = {
  [SprintStatus.COMPLETED]: {
    title: 'You finished.',
    body: 'Every day proved. The record of it is below, with links to everything you made.',
  },
  [SprintStatus.INCOMPLETE]: {
    title: 'You reached the end.',
    body: 'Not every day landed, but you were there on the last one. The full record is below.',
  },
  [SprintStatus.FAILED]: {
    title: 'That sprint closed.',
    body: 'The days you did prove are still there, and so is everything you made in them.',
  },
  [SprintStatus.QUIT]: {
    title: 'That sprint ended.',
    body: 'The work you proved before stopping is still yours. It is all kept.',
  },
  default: {
    title: 'No sprint running.',
    body: 'Pick something to build and we will turn it into a day-by-day plan.',
  },
};
