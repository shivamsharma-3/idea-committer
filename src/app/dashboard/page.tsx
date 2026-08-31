import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BanStatus, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { PHASE_LABEL } from '@/lib/phases';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your sprint',
  robots: { index: false, follow: false },
};

const LIVE: SprintStatus[] = [SprintStatus.ACTIVE, SprintStatus.PAUSED];

export default async function DashboardPage() {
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
      <div className="mx-auto w-full max-w-[36rem] px-6 py-20">
        <h1 className="display text-[2rem] leading-tight">Your sprint ended early.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          You cannot start a new sprint until{' '}
          {user.banLiftDate.toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          .
        </p>
        <p className="mt-6 font-serif text-[3rem] leading-none tabular-nums">{daysLeft}</p>
        <p className="mt-1 text-[0.875rem] text-muted-foreground">
          {daysLeft === 1 ? 'day remaining' : 'days remaining'}
        </p>

        <div className="hairline mt-10 pt-8">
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
      <div className="mx-auto w-full max-w-[36rem] px-6 py-20">
        <h1 className="display text-[2rem] leading-tight">You stopped partway through setup.</h1>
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
      <div className="mx-auto w-full max-w-[36rem] px-6 py-20">
        <h1 className="display text-[2rem] leading-tight">No sprint running.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Pick something to build and we will turn it into a day-by-day plan.
        </p>
        <Button className="mt-8" asChild>
          <Link href="/">Pick an idea</Link>
        </Button>
      </div>
    );
  }

  // ---- Launched, plan not generated yet ------------------------------------
  if (!sprint.plan) {
    return (
      <div className="mx-auto w-full max-w-[36rem] px-6 py-20">
        <h1 className="display text-[2rem] leading-tight">Your plan is not built yet.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          Your sprint is set up and waiting on its execution plan.
        </p>
        <div className="mt-6 rounded-lg border border-border bg-muted/50 p-4">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Your commitment
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{sprint.commitment}</p>
        </div>
        <Button className="mt-8" asChild>
          <Link href="/sprint/pace">Choose your pace and generate the plan</Link>
        </Button>
      </div>
    );
  }

  // ---- Running -------------------------------------------------------------
  return (
    <div className="mx-auto w-full max-w-[52rem] px-6 py-12">
      <p className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
        {PHASE_LABEL[sprint.currentPhase]}
      </p>
      <h1 className="display mt-2 text-[1.75rem] leading-tight">{sprint.commitment}</h1>
      <p className="mt-3 text-[0.9375rem] tabular-nums text-muted-foreground">
        Day {sprint.currentDay} of {sprint.totalDuration} · {sprint._count.tasks} tasks ·{' '}
        {sprint.skipsUsed}/3 skips used
      </p>

      <div className="hairline mt-10 pt-8">
        <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
          The daily task view, proof submission, skips and disputes are the next thing being
          built. Your plan is generated and stored; nothing here is lost.
        </p>
      </div>
    </div>
  );
}
