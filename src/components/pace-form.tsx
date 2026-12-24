'use client';

import * as React from 'react';
import { Budget, Pace } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OptionCard } from '@/components/ui/option-card';
import { LoadingPanel } from '@/components/ui/loader';
import { EXPERIENCE_LEVELS, EXPERIENCE_LABEL, type ExperienceLevel } from '@/lib/experience';
import { cn } from '@/lib/utils';

// This screen creates the outline. The plan page expands it and handles retries.
const PACE_OPTIONS: Array<{ value: Pace; title: string; body: string; badge?: string }> = [
  {
    value: Pace.AI_RECOMMENDED,
    title: 'Suggest a pace',
    body: 'Based on your idea and available time.',
    badge: 'Recommended',
  },
  { value: Pace.SLOW, title: 'Slow', body: '1-2 hours a day. More days, smaller steps.' },
  {
    value: Pace.MODERATE,
    title: 'Moderate',
    body: '3-4 hours a day. Balanced tasks and milestones.',
  },
  { value: Pace.FAST, title: 'Fast', body: '5+ hours a day. Larger tasks.' },
];

const BUDGET_OPTIONS: Array<{ value: Budget; label: string }> = [
  { value: Budget.ZERO, label: 'Free tools only' },
  { value: Budget.UNDER_50, label: 'Under $50' },
  { value: Budget.UNDER_200, label: 'Under $200' },
  { value: Budget.OVER_200, label: 'Over $200' },
];

/** The outline stage only. Short, so these do not over-promise. */
const WAITING_STEPS = [
  'Reviewing your idea and available time.',
  'Planning your milestones.',
  'Mapping out your daily tasks.',
];

export type PaceFormProps = {
  commitment: string;
  initial: {
    skills: string[];
    dailyHours: number | null;
    dailyMinutes: number | null;
    targetDays: number | null;
    budget: Budget | null;
    experienceLevel: ExperienceLevel | null;
    pace: Pace | null;
  };
};

type Phase = 'form' | 'outlining' | 'error';

export function PaceForm({ commitment, initial }: PaceFormProps) {
  const [phase, setPhase] = React.useState<Phase>('form');
  const [error, setError] = React.useState<string | null>(null);

  const [pace, setPace] = React.useState<Pace>(initial.pace ?? Pace.AI_RECOMMENDED);
  const [skills, setSkills] = React.useState(initial.skills.join(', '));
  const [hours, setHours] = React.useState(initial.dailyHours ? String(initial.dailyHours) : '');
  const [budget, setBudget] = React.useState<Budget>(initial.budget ?? Budget.ZERO);
  const [experience, setExperience] = React.useState<ExperienceLevel | null>(
    initial.experienceLevel,
  );

  async function submit() {
    setError(null);
    setPhase('outlining');

    const parsedHours = initial.dailyMinutes || hours.trim() === '' ? null : Number(hours);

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
        setError(data?.message ?? 'We couldn’t build your plan. Try again.');
        setPhase('error');
        return;
      }

      // The outline is written, so every day's title now exists. The plan
      // page can show the whole shape immediately and fill in the detail as
      // it arrives - which beats holding someone on a spinner for the minutes
      // that takes. It also drives the remaining expansion from there.
      window.location.replace('/sprint/plan');
    } catch {
      setError('Check your connection and try again.');
      setPhase('error');
    }
  }

  if (phase === 'outlining') {
    return (
      <div className="mt-7">
        <div className="border-l-2 border-primary bg-muted/40 p-4">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Building a plan for
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{commitment}</p>
        </div>

        {/*
          This is only the outline stage now - one model call, thirty seconds
          or so. The moment it lands the page hands off to /sprint/plan, where
          the whole shape is visible and the days fill in one by one. Nobody
          waits on a spinner for the several minutes that takes.
        */}
        <LoadingPanel
          title="Building your plan…"
          steps={WAITING_STEPS}
          interval={7_000}
          className="mt-4"
        />
      </div>
    );
  }

  return (
    <div className="mt-7">
      <details className="group rounded-xl border bg-muted/30 px-4">
        <summary className="cursor-pointer py-3 text-sm font-medium text-primary">
          {initial.dailyMinutes
            ? `${initial.targetDays ? initial.targetDays + ' days · ' : ''}${initial.dailyMinutes} minutes a day`
            : 'Your commitment'}
          <span className="sr-only"> — Show idea</span>
        </summary>
        <p className="break-words pb-4 text-[0.9375rem] leading-relaxed">{commitment}</p>
      </details>

      {!initial.dailyMinutes && (
        <section className="mt-7">
          <h2 className="display text-[1.5rem] leading-snug">Choose your pace</h2>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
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
      )}

      <section className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="experience">Coding experience (optional)</Label>
          <select
            id="experience"
            value={experience ?? ''}
            onChange={(event) =>
              setExperience(EXPERIENCE_LEVELS.find((level) => level === event.target.value) ?? null)
            }
            className="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="">No preference</option>
            {EXPERIENCE_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level === 'NO_CODE_AI' ? 'No-code or AI tools' : EXPERIENCE_LABEL[level]}
              </option>
            ))}
          </select>
          {experience && (
            <p className="mt-2 text-[.8125rem] text-muted-foreground">
              {EXPERIENCE_BODY[experience]}
            </p>
          )}
        </div>
        {!initial.dailyMinutes && (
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
              Choose a pace you can maintain.
            </p>
          </div>
        )}

        <div>
          <Label htmlFor="skills">Skills you already have (optional)</Label>
          <Input
            id="skills"
            value={skills}
            onChange={(e) => setSkills(e.target.value)}
            placeholder="sales, writing, design"
            className="mt-2"
          />
          <p className="mt-2 text-[0.8125rem] text-muted-foreground">
            Separate skills with commas.
          </p>
        </div>
      </section>

      <section className="mt-7">
        <p id="budget-label" className="text-sm font-medium">
          Tool budget
        </p>
        <div
          role="group"
          aria-labelledby="budget-label"
          className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {BUDGET_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={budget === option.value}
              onClick={() => setBudget(option.value)}
              className={cn(
                'min-h-11 rounded-xl border px-1.5 py-1.5 text-[0.8125rem] transition-colors',
                budget === option.value
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:border-input',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <p role="alert" className="mt-8 text-[0.875rem] text-destructive">
          {error}
        </p>
      )}

      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button onClick={submit}>Build my plan</Button>
        <p className="text-[0.8125rem] text-muted-foreground">
          Return to My sprint to pick up where you left off.
        </p>
      </div>
    </div>
  );
}

const EXPERIENCE_BODY: Record<ExperienceLevel, string> = {
  NO_CODE_AI: 'Use visual tools and AI without writing code.',
  BEGINNER: 'I can adapt a tutorial.',
  INTERMEDIATE: 'I can build and debug my own projects.',
  ADVANCED: 'I build custom systems independently.',
};
