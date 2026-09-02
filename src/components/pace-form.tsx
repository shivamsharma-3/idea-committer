'use client';

import * as React from 'react';
import Link from 'next/link';
import { Budget, Pace } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OptionCard } from '@/components/ui/option-card';
import { LoadingPanel } from '@/components/ui/loader';
import { EXPERIENCE_LEVELS, EXPERIENCE_LABEL, type ExperienceLevel } from '@/lib/experience';
import { cn } from '@/lib/utils';

/**
 * The pace screen: the last thing asked before a plan exists.
 *
 * It also collects skills, hours and budget. Those were not asked during setup
 * because nothing read them yet - the planner is the first consumer, and a
 * plan built without them is generic in exactly the way that makes people
 * abandon it on day three.
 *
 * Generation takes minutes and cannot fit in one request, so this page drives
 * it: one call to draft the outline, then a loop of expand calls each writing
 * a few days, until every task exists. That loop is also where the progress
 * count comes from, which is why it is a real "17 of 30 days written" rather
 * than a spinner and a guess.
 *
 * Closing the tab does not lose the work - the hourly sweep finishes stranded
 * plans - it only means finishing later.
 */

const PACE_OPTIONS: Array<{ value: Pace; title: string; body: string; badge?: string }> = [
  {
    value: Pace.AI_RECOMMENDED,
    title: 'Let the planner decide',
    body: 'It weighs the idea against the hours you actually have and picks one.',
    badge: 'Recommended',
  },
  { value: Pace.SLOW, title: 'Slow', body: '1-2 hours a day. More days, smaller steps.' },
  { value: Pace.MODERATE, title: 'Moderate', body: '3-4 hours a day. Balanced tasks and milestones.' },
  { value: Pace.FAST, title: 'Fast', body: '5+ hours a day. Bigger tasks, less hand-holding.' },
];

const BUDGET_OPTIONS: Array<{ value: Budget; label: string }> = [
  { value: Budget.ZERO, label: 'Nothing' },
  { value: Budget.UNDER_50, label: 'Under $50' },
  { value: Budget.UNDER_200, label: 'Under $200' },
  { value: Budget.OVER_200, label: 'Over $200' },
];

/**
 * What is actually happening, in order, so the wait is legible.
 *
 * The last two lines say plainly why it is slow. It is slow because every day
 * is written on its own rather than mass-produced, and because the free model
 * tier meters how fast that can happen. Both are true, and a person told the
 * real reason waits better than one watching a spinner.
 */
const WAITING_STEPS = [
  'Reading your commitment and working out how long this actually takes.',
  'Laying out the days and deciding what lands in each phase.',
  'Writing day 1 first, so you can start as soon as it lands.',
  'Now the rest: each day gets its own instructions, deliverable and tool.',
  'Every day is written individually, which is why this is not instant - it is also why none of them are filler.',
  'Still going. Nothing is lost if you leave: the plan finishes on its own.',
];

export type PaceFormProps = {
  commitment: string;
  initial: {
    skills: string[];
    dailyHours: number | null;
    budget: Budget | null;
    experienceLevel: ExperienceLevel | null;
    pace: Pace | null;
  };
  /** True when a run was already in flight when the page loaded. */
  alreadyRunning: boolean;
};

/**
 * 'outlining' is a separate state from 'working' on purpose.
 *
 * The expand loop is triggered by entering 'working', so flipping to it before
 * the outline POST returns fires the first expand call against a sprint that
 * has no plan row yet - which fails with "no plan to expand" while the outline
 * is still being drawn. The two stages are sequential and the state has to say
 * so.
 */
type Phase = 'form' | 'outlining' | 'working' | 'error';

export function PaceForm({ commitment, initial, alreadyRunning }: PaceFormProps) {
  const [phase, setPhase] = React.useState<Phase>(alreadyRunning ? 'working' : 'form');
  const [error, setError] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);

  const [pace, setPace] = React.useState<Pace>(initial.pace ?? Pace.AI_RECOMMENDED);
  const [skills, setSkills] = React.useState(initial.skills.join(', '));
  const [hours, setHours] = React.useState(initial.dailyHours ? String(initial.dailyHours) : '');
  const [budget, setBudget] = React.useState<Budget | null>(initial.budget);
  const [experience, setExperience] = React.useState<ExperienceLevel | null>(
    initial.experienceLevel,
  );

  // ---- Driving the build --------------------------------------------------
  // Expansion happens a few tasks per request because a whole plan does not
  // fit in one serverless invocation. This page is the loop: it calls expand
  // until every task exists. Closing the tab does not lose the work - the
  // hourly sweep finishes stranded plans - it just finishes later.
  const drive = React.useCallback(async () => {
    let lastDone = -1;
    let stalls = 0;

    for (let guard = 0; guard < 40; guard += 1) {
      let res: Response;
      try {
        res = await fetch('/api/l2/plan/expand', { method: 'POST' });
      } catch {
        // A dropped connection loses at most one batch. Wait and resume.
        await new Promise((r) => setTimeout(r, 5_000));
        continue;
      }

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(data?.message ?? 'The planner stopped partway. Try again.');
        setPhase('error');
        return;
      }

      const data = (await res.json()) as { state: string; done: number; total: number };
      setProgress({ done: data.done, total: data.total });

      if (data.state === 'ready') {
        // A full reload, not a soft push: the dashboard is a server component
        // and its cached render predates the plan.
        window.location.href = '/dashboard';
        return;
      }

      // A call that wrote nothing means the provider's per-minute budget is
      // still exhausted. Calling straight back would spend the next window on
      // another rejection, so wait one out first.
      if (data.done === lastDone) {
        stalls += 1;
        if (stalls >= 6) break;
        await new Promise((r) => setTimeout(r, 30_000));
      } else {
        stalls = 0;
        lastDone = data.done;
      }
    }

    setError(
      'The planner is being rate limited and could not finish. Nothing is lost - the days ' +
        'already written are saved, and it will finish on its own within the hour.',
    );
    setPhase('error');
  }, []);

  React.useEffect(() => {
    if (phase !== 'working') return;
    void drive();
  }, [phase, drive]);

  // Read the count once on mount.
  //
  // Someone returning to a half-built plan enters 'working' with no progress
  // yet, and the first expand call can take three minutes to answer - so the
  // counter and the "start day 1" button, the two things that make the wait
  // bearable, were invisible for exactly the stretch that needed them.
  React.useEffect(() => {
    if (!alreadyRunning) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/l2/plan', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { done?: number; total?: number };
        if (!cancelled && data.total) setProgress({ done: data.done ?? 0, total: data.total });
      } catch {
        // The expand loop reports progress too; this is only a head start.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [alreadyRunning]);

  async function submit() {
    setError(null);
    setPhase('outlining');

    const parsedHours = hours.trim() === '' ? null : Number(hours);

    try {
      const res = await fetch('/api/l2/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pace,
          skills: skills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12),
          dailyHours: Number.isFinite(parsedHours) ? parsedHours : null,
          budget,
          experienceLevel: experience,
        }),
      });

      if (!res.ok && res.status !== 202) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(data?.message ?? 'We could not start the planner.');
        setPhase('error');
        return;
      }

      const data = (await res.json().catch(() => null)) as { total?: number } | null;
      if (data?.total) setProgress({ done: 0, total: data.total });

      // Only now does the plan row exist and the expand loop have something
      // to work on.
      setPhase('working');
    } catch {
      setError('The network dropped before the planner started.');
      setPhase('error');
    }
  }

  if (phase === 'working' || phase === 'outlining') {
    return (
      <div className="mt-10">
        {/*
          The commitment stays on screen while the plan is built.

          Without it this is a dark page with a small mark floating in the
          middle of it, and several minutes of that reads as broken. Keeping
          the one line that matters visible also means the wait is spent
          looking at the thing being planned.
        */}
        <div className="border-l-2 border-primary bg-muted/40 p-4">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Building a plan for
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{commitment}</p>
        </div>

        <LoadingPanel
          title="Building your plan."
          steps={WAITING_STEPS}
          interval={9_000}
          progress={progress}
          className="mt-4"
        />

        {/*
          You do not have to wait for all of it.

          The planner writes day 1 first, and day 1 is the only day you can
          act on today - the rest unlock on their own dates regardless. Making
          people watch a progress counter for the other thirty-seven is a wait
          with nothing at the end of it, which is the exact feeling this
          product exists to remove.
        */}
        {progress && progress.done >= 1 ? (
          <div className="mt-2 flex flex-col items-center gap-3">
            <Button asChild>
              <Link href="/sprint/day/1">Start day 1 now</Link>
            </Button>
            <p className="mx-auto max-w-[42ch] text-center text-[0.8125rem] leading-relaxed text-muted-foreground">
              Day 1 is ready. The rest of the plan keeps being written while you work on it, and
              finishes on its own.
            </p>
          </div>
        ) : (
          <p className="mx-auto max-w-[42ch] text-center text-[0.8125rem] leading-relaxed text-muted-foreground">
            Close the tab if you like. It carries on without you and finishes on its own.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-10">
      <div className="border-l-2 border-primary bg-muted/40 p-4">
        <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
          Your commitment
        </p>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{commitment}</p>
      </div>

      <section className="mt-10">
        <h2 className="display text-[1.5rem] leading-snug">How hard do you want this?</h2>
        <p className="mt-2.5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          This sets how much lands on each day and how long the sprint runs. It cannot be
          changed once the plan is built.
        </p>
        <div className="mt-7 grid gap-2.5">
          {PACE_OPTIONS.map((option) => (
            <OptionCard
              key={option.value}
              selected={pace === option.value}
              onClick={() => setPace(option.value)}
              title={option.title}
              body={option.body}
              badge={option.badge}
            />
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="display text-[1.5rem] leading-snug">How do you build?</h2>
        <p className="mt-2.5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          This decides which tools the plan is allowed to reach for.
        </p>
        <div className="mt-7 grid gap-2.5">
          {EXPERIENCE_LEVELS.map((level) => (
            <OptionCard
              key={level}
              selected={experience === level}
              onClick={() => setExperience(level)}
              title={EXPERIENCE_LABEL[level]}
              body={EXPERIENCE_BODY[level]}
            />
          ))}
        </div>
      </section>

      <section className="mt-12 grid gap-7 sm:grid-cols-2">
        <div>
          <Label htmlFor="hours">Hours a day, realistically</Label>
          <Input
            id="hours"
            type="number"
            min={1}
            max={16}
            inputMode="numeric"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            placeholder="3"
            className="mt-2"
          />
          <p className="mt-2 text-[0.8125rem] text-muted-foreground">
            The number you will still have on a bad week, not your best day.
          </p>
        </div>

        <div>
          <Label htmlFor="skills">What you are already good at</Label>
          <Input
            id="skills"
            value={skills}
            onChange={(e) => setSkills(e.target.value)}
            placeholder="sales, writing, design"
            className="mt-2"
          />
          <p className="mt-2 text-[0.8125rem] text-muted-foreground">
            Comma separated. The plan spends fewer days on these.
          </p>
        </div>
      </section>

      <section className="mt-10">
        <Label>What you can spend on tools</Label>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {BUDGET_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={budget === option.value}
              onClick={() => setBudget(budget === option.value ? null : option.value)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-[0.8125rem] transition-colors',
                budget === option.value
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:border-input',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="mt-2.5 text-[0.8125rem] text-muted-foreground">
          Every task names a free option regardless. This only decides what else gets suggested.
        </p>
      </section>

      {error && (
        <p role="alert" className="mt-8 text-[0.875rem] text-destructive">
          {error}
        </p>
      )}

      <div className="mt-10 flex items-center gap-4">
        <Button onClick={submit}>Build my plan</Button>
        <p className="text-[0.8125rem] text-muted-foreground">Takes a few minutes.</p>
      </div>
    </div>
  );
}

const EXPERIENCE_BODY: Record<ExperienceLevel, string> = {
  NO_CODE_AI:
    'You ship with AI and no-code tools. No task will require writing code by hand.',
  BEGINNER: 'You can follow a tutorial and change things, but not build from nothing yet.',
  INTERMEDIATE: 'You have shipped something before and can debug your own work.',
  ADVANCED: 'You build custom backends and do not need the steps spelled out.',
};
