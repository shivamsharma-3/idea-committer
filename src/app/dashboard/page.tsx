import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BanStatus, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { MAX_SKIPS, PHASE_LABEL, quitLabelFor, rulesFor } from '@/lib/phases';
import { summarise } from '@/lib/sprint';
import { SprintBoard } from '@/components/sprint-board';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your sprint',
  robots: { index: false, follow: false },
};

const LIVE: SprintStatus[] = [SprintStatus.ACTIVE, SprintStatus.PAUSED];
const OPEN: TaskStatus[] = [TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS, TaskStatus.DISPUTED];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ restored?: string }>;
}) {
  const restored = (await searchParams).restored === '1';
  const user = await getCurrentUser();
  if (!user) redirect('/register');

  const [sprint, draft] = await Promise.all([
    prisma.sprint.findFirst({
      where: { userId: user.id, status: { in: LIVE } },
      orderBy: { createdAt: 'desc' },
      include: { plan: true, _count: { select: { tasks: true } } },
    }),
    prisma.sprint.findFirst({
      where: { userId: user.id, status: SprintStatus.SETUP },
      orderBy: { createdAt: 'desc' },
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
              <Link href="/">Browse ideas</Link>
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
    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <h1 className="display text-[clamp(2rem,6vw,3rem)]">No sprint running.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Pick something to build and we will turn it into a day-by-day plan.
        </p>
        <Button className="mt-8" asChild>
          <Link href="/">Pick an idea</Link>
        </Button>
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
          <Link href="/sprint/pace">
            {sprint.plan ? 'Finish building my plan' : 'Choose your pace and generate the plan'}
          </Link>
        </Button>
      </div>
    );
  }

  // ---- Running -------------------------------------------------------------
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
    select: { dayNumber: true, taskTitle: true, status: true, dueAt: true },
  });

  const progress = summarise(tasks);
  const today = tasks.find((task) => OPEN.includes(task.status)) ?? null;
  const rules = rulesFor(sprint.currentPhase);
  const daysRemaining = Math.max(0, sprint.totalDuration - sprint.currentDay);

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-12 sm:px-6">
      {restored && (
        <p className="mb-8 rounded-lg border-l-2 border-primary bg-primary/[0.04] p-4 text-[0.9375rem] leading-relaxed">
          Your sprint is back exactly as it was. Nothing was lost.
        </p>
      )}

      <p className="eyebrow">{PHASE_LABEL[sprint.currentPhase]}</p>
      <h1 className="display-lower mt-4 max-w-[30ch] text-[clamp(1.5rem,4vw,2.25rem)]">
        {sprint.commitment}
      </h1>
      <p className="stat mt-5 text-[0.8125rem] text-muted-foreground">
        Day {sprint.currentDay} of {sprint.totalDuration} · {progress.completed} done ·{' '}
        {progress.missed} missed · {sprint.skipsUsed}/{MAX_SKIPS} skips used
      </p>

      {sprint.reviewOpenedAt && (
        <div className="mt-8 rounded-lg border-l-2 border-destructive bg-destructive/[0.05] p-4">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Open for review
          </p>
          <p className="mt-2 text-[0.9375rem] leading-relaxed">
            {sprint.consecutiveMisses} days have gone by without proof. Submitting anything for
            the open day closes this. Nothing has been decided.
          </p>
        </div>
      )}

      {/* ---- Today ------------------------------------------------------- */}
      {today ? (
        <section className="mt-10 rounded-xl border p-5 sm:p-6">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Day {today.dayNumber}
          </p>
          <h2 className="display-lower mt-2 text-[1.375rem] leading-snug">{today.taskTitle}</h2>
          <Button className="mt-5" asChild>
            <Link href={`/sprint/day/${today.dayNumber}`}>Open today&rsquo;s task</Link>
          </Button>
        </section>
      ) : (
        <section className="mt-10 rounded-xl border p-5 sm:p-6">
          <h2 className="display-lower text-[1.375rem] leading-snug">Nothing open right now.</h2>
          <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
            The next day unlocks at your check-in time.
          </p>
        </section>
      )}

      <SprintBoard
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
