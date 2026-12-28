import { NotificationLink } from '@/components/notification-link';
import { Recovery } from '@/components/accountability/recovery';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { StallPanel } from '@/components/stall-panel';
import { cooldownUntil, getCurrentUser } from '@/lib/auth';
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
import { taskDeadline } from '@/lib/sprint';
import { SprintBoard } from '@/components/sprint-board';
import { stripMarkdown } from '@/lib/prose';
import { estimate, proofLabel, sprintTime } from '@/lib/task-display';
import { Trail } from '@/components/marketing/trail';
import { formatMinuteLabel } from '@/lib/time';
import {
  ArrowRight,
  CalendarClock,
  Clock3,
  LockKeyhole,
  Map,
  Paperclip,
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

import { SaleProgress } from '@/components/sale-progress';
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ restored?: string }>;
}) {
  const restored = (await searchParams).restored === '1';
  const user = await getCurrentUser();
  if (!user) redirect('/register?intent=returning&to=/dashboard');

  const [sprint, draft, finished] = await Promise.all([
    prisma.sprint.findFirst({
      where: { userId: user.id, status: { in: LIVE } },
      orderBy: { createdAt: 'desc' },
      include: {
        salesProgress:true,
        plan: { select: { id: true } },
        idea: { select: { research:true,name: true, category: true, difficulty: true } },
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
      select: {
        id: true,
        status: true,
        commitment: true,
        timezone: true,
        quitUndo: { select: { id: true, used: true, expiresAt: true } },
      },
    }),
  ]);

  const settings = (
    <Link
      href="/accountability"
      className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
    >
      Manage accountability
    </Link>
  );
  const visibility = (
    <div className="flex flex-wrap items-baseline gap-x-5">
      {settings}
      <NotificationLink user={user} />
    </div>
  );
  const recovery =
    finished?.status === 'QUIT' && !sprint ? (
      <Recovery sprintId={finished.id} undo={finished.quitUndo} timezone={finished.timezone} />
    ) : null;

  // ---- Screen 18: banned ---------------------------------------------------
  const liftDate = cooldownUntil(user);
  if (liftDate) {
    const daysLeft = Math.max(0, Math.ceil((liftDate.getTime() - Date.now()) / 86_400_000));

    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">Your sprint ended early.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          You cannot start a new sprint until{' '}
          {liftDate.toLocaleDateString(undefined, {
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

        {recovery}
        {visibility}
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
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">Finish setting up your sprint</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Your answers are saved. Continue where you left off.
        </p>
        <Button className="mt-8" asChild>
          <Link href="/setup">Pick up where you left off</Link>
        </Button>
        <div>
          {recovery}
          {visibility}
        </div>
      </div>
    );
  }

  // ---- Nothing running -----------------------------------------------------
  if (!sprint) {
    const ended = finished ? (ENDED_COPY[finished.status] ?? ENDED_COPY.default) : null;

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

        {recovery}
        {visibility}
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
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">
          {sprint.plan ? 'Your plan is underway' : 'Your sprint is set up'}
        </h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          {sprint.plan
            ? 'Follow along as each daily task is prepared.'
            : 'Add your skills and budget to tailor the daily tasks to you.'}
        </p>
        <div className="mt-8 border-l-2 border-primary bg-muted/40 p-4">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Your commitment
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{sprint.commitment}</p>
        </div>
        <Button className="mt-8" asChild>
          <Link href={sprint.plan ? '/sprint/plan' : '/sprint/pace'}>
            {sprint.plan ? 'Watch your plan being written' : 'Customize my plan'}
          </Link>
        </Button>
        <div>{visibility}</div>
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
      phase: true,
      proofReviewNote: true,
      deliverable: true,
      estimatedHours: true,
      proofKind: true,
      status: true,
      dueAt: true,
    },
  });

  const pausesUsed = await prisma.analyticsEvent.count({
    where: { sprintId: sprint.id, name: 'sprint_paused' },
  });
  const paused = sprint.status === SprintStatus.PAUSED;
  const today = tasks.find((task) => OPEN.includes(task.status));
  const next = tasks.find((task) => task.status === TaskStatus.LOCKED);
  const focus = today ?? next ?? tasks.at(-1);
  const focusDay = focus?.dayNumber ?? sprint.currentDay;
  const phase = focus?.phase ?? sprint.currentPhase;
  const deadline = today ? taskDeadline(sprint, today, tasks[tasks.indexOf(today) + 1]) : null;
  const rules = rulesFor(sprint.currentPhase);
  const daysRemaining = Math.max(0, sprint.totalDuration - sprint.currentDay);
  const done = tasks.filter((task) => task.status === TaskStatus.COMPLETED).length;
  const skipped = tasks.filter((task) => task.status === TaskStatus.OVERRIDDEN).length;
  const missed = tasks.filter((task) => task.status === TaskStatus.MISSED).length;
  const last = tasks
    .filter((task) => !OPEN.includes(task.status) && task.status !== TaskStatus.LOCKED)
    .at(-1);
  const privacy = sprint.intensityLevel;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <div className="mx-auto w-full max-w-measure px-5 py-8 sm:px-6 sm:py-12">
      {restored && (
        <p role="status" className="mb-6 rounded-xl bg-primary/10 p-4 text-sm">
          Your sprint has been restored.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex items-center gap-3">
          <p className="eyebrow">My sprint</p>
          <span className="flex items-center gap-1.5 border-l pl-3 text-xs capitalize text-muted-foreground">
            {privacy === 'PRIVATE' ? (
              <LockKeyhole className="size-3.5" />
            ) : (
              <Users className="size-3.5" />
            )}
            {privacy.toLowerCase()}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4">
          <NotificationLink user={user} />
          <Link
            href="/account"
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            Account
          </Link>
          <Link
            href="/sprint/plan"
            className="flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline underline-offset-4"
          >
            <Map className="size-4" />
            Full plan
          </Link>
        </div>
      </div>
      <h1 className="display mt-2 max-w-[38ch] break-words text-[clamp(1.9rem,4vw,3rem)] leading-[1.12]">
        {sprint.idea?.name ||
          (sprint.commitment.length <= 100 ? sprint.commitment : 'Your project')}
      </h1>
      {(sprint.idea?.name || sprint.commitment.length > 100) &&
        sprint.idea?.name !== sprint.commitment && (
          <p className="mt-2 max-w-3xl break-words text-sm leading-relaxed text-muted-foreground">
            {sprint.commitment}
          </p>
        )}

      <SaleProgress sprintId={sprint.id} initial={sprint.salesProgress} trial={(sprint.idea?.research as {trial?:string}|null)?.trial} currency={(sprint.idea?.research as {currency?:string}|null)?.currency} />
      {sprint.reviewOpenedAt && !paused && (
        <div id="review" className="scroll-mt-24">
          <StallPanel missedDays={sprint.consecutiveMisses} />
        </div>
      )}
      {sprint.restructuredAt && !sprint.reviewOpenedAt && (
        <p className="mt-4 text-sm text-muted-foreground">
          Plan updated{' '}
          {sprint.restructuredAt.toLocaleDateString('en-US', {
            day: 'numeric',
            month: 'long',
            timeZone: sprint.timezone,
          })}{' '}
          after your review.
        </p>
      )}

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-7">
        <section className="flex min-w-0 flex-col rounded-2xl border bg-card p-5 shadow-md sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow flex items-center gap-2 font-medium">
              <span className="size-2 rounded-full bg-primary" />
              {paused
                ? 'Paused'
                : today
                  ? `Day ${focusDay} · Today's task`
                  : next
                    ? 'Between tasks'
                    : 'Sprint wrap-up'}
            </p>
            <p className="text-xs text-muted-foreground">{PHASE_LABEL[phase]}</p>
          </div>
          {paused ? (
            <>
              <h2 className="display mt-6 text-3xl">Your sprint is paused</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Your remaining tasks will be rescheduled when you resume. You can still read the
                instructions.
              </p>
              <a className="link mt-6 self-start" href="#sprint-controls">
                Go to resume options
              </a>
            </>
          ) : today ? (
            <>
              <h2 className="display mt-5 break-words text-[clamp(1.65rem,3vw,2.25rem)] leading-tight">
                {stripMarkdown(today.taskTitle)}
              </h2>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[.8125rem] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Clock3 className="size-4" />
                  {estimate(today.estimatedHours)} estimated
                </span>
                <span className="flex items-center gap-1.5">
                  <Paperclip className="size-4" />
                  {proofLabel[today.proofKind]}
                </span>
              </div>
              <div className="my-6 rounded-xl bg-primary/[.06] p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-primary">What to deliver</h3>
                <p className="mt-1.5 break-words text-[.9375rem] leading-relaxed">
                  {stripMarkdown(today.deliverable)}
                </p>
              </div>
              {today.proofReviewNote && (
                <p className="mb-4 text-sm text-muted-foreground">
                  Your last submission has feedback. Review it before sending an update.
                </p>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3">
                <Button size="lg" asChild className="w-full sm:w-auto">
                  <Link href={`/sprint/day/${today.dayNumber}`}>
                    {today.proofReviewNote ? 'Review feedback' : 'Open today’s task'}{' '}
                    <ArrowRight data-arrow />
                  </Link>
                </Button>
                <Link
                  className="flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline underline-offset-4"
                  href={`/sprint/day/${today.dayNumber}#proof`}
                >
                  Go to proof <ArrowRight className="size-4" />
                </Link>
              </div>
              {deadline && (
                <p className="mt-4 flex items-center gap-2 text-xs leading-relaxed text-muted-foreground">
                  <CalendarClock className="size-4 shrink-0" />
                  Due {sprintTime(deadline, sprint.timezone)}
                </p>
              )}
            </>
          ) : (
            <>
              <h2 className="display mt-6 text-3xl">
                {last?.status === TaskStatus.COMPLETED
                  ? `Day ${last.dayNumber} complete`
                  : next
                    ? 'Your next task is scheduled'
                    : 'All days have closed'}
              </h2>
              {next ? (
                <div className="my-5 rounded-xl bg-primary/[.06] p-5">
                  <p className="eyebrow">Up next · Day {next.dayNumber}</p>
                  <p className="mt-2 break-words font-medium">{stripMarkdown(next.taskTitle)}</p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {next.dueAt
                      ? `Scheduled for ${sprintTime(next.dueAt, sprint.timezone)}`
                      : 'Waiting for the next check-in.'}
                  </p>
                </div>
              ) : (
                <p className="my-5 text-sm leading-relaxed text-muted-foreground">
                  Your summary will appear here after the next sprint update.
                </p>
              )}
              {last && (
                <Link
                  className="link mt-auto self-start text-sm"
                  href={`/sprint/day/${last.dayNumber}`}
                >
                  Review day {last.dayNumber}
                </Link>
              )}
            </>
          )}
        </section>
        <aside
          aria-label="Sprint progress"
          className="overflow-hidden rounded-2xl border bg-card shadow-sm"
        >
          <div className="hidden lg:block">
            <Trail />
          </div>
          <div className="p-5 sm:p-6">
            <h2 className="display text-[1.65rem] leading-tight">Sprint progress</h2>
            <div className="mt-4 flex items-baseline justify-between gap-2 text-sm">
              <span>
                {done} of {tasks.length} completed
              </span>
              <span className="stat text-primary">{percent}%</span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Tasks completed"
              aria-valuenow={percent}
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              {skipped} skipped · {missed} missed · {tasks.length - done - skipped - missed}{' '}
              remaining
            </p>
            <dl className="mt-5 space-y-3 border-t pt-4 text-[.8125rem]">
              {[
                ['Daily check-in', formatMinuteLabel(sprint.checkinMinute)],
                ['Time zone', sprint.timezone.replace(/_/g, ' ')],
                ...(sprint.dailyMinutes ? [['Daily budget', `${sprint.dailyMinutes} min`]] : []),
                ['Skips left', `${Math.max(0, MAX_SKIPS - sprint.skipsUsed)} of ${MAX_SKIPS}`],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {settings}
          </div>
        </aside>
      </div>

      <SprintBoard
        wall={
          privacy === 'PUBLIC'
            ? {
                name: user.displayName?.trim() || 'Anonymous',
                idea: sprint.idea?.name ?? sprint.ideaText ?? sprint.commitment.slice(0, 120),
                day: sprint.currentDay,
                total: sprint.totalDuration,
              }
            : null
        }
        paused={sprint.status === SprintStatus.PAUSED}
        canPause={pausesUsed < MAX_PAUSES}
        maxPauseDays={MAX_PAUSE_DAYS}
        banDays={SERIOUSNESS[sprint.seriousness].bindsToBan ? BAN_DAYS : null}
        currentDay={focusDay}
        quitLabel={quitLabelFor(sprint.currentPhase, daysRemaining)}
        undoWindowHours={rules.undoWindowHours}
        days={tasks.map((task) => ({
          dayNumber: task.dayNumber,
          title: stripMarkdown(task.taskTitle),
          status: task.status,
          opens: task.dueAt && !paused ? sprintTime(task.dueAt, sprint.timezone) : null,
        }))}
      />
    </div>
  );
}

const ENDED_COPY: Record<string, { title: string; body: string }> = {
  [SprintStatus.COMPLETED]: {
    title: 'You finished.',
    body: 'Your summary shows what you delivered and which days you skipped.',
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
