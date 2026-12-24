'use client';

import * as React from 'react';
import Link from 'next/link';
import { ScoreView, type ScoreWarning } from './score-view';
import { Button } from '@/components/ui/button';
import { getSessionId } from '@/lib/session-id';
import type { Scores, ScoreSource } from '@/lib/scoring';
import type { ExperienceLevel } from '@/lib/experience';
import type { Difficulty } from '@prisma/client';
import { LoadingPanel } from '@/components/ui/loader';
import { OptionCard } from '@/components/ui/option-card';

type Result = {
  scoreId: string;
  scores: Scores;
  total: number;
  interpretation: string;
  warnings: ScoreWarning[];
  source?: ScoreSource;
  degraded: boolean;
};

/**
 * Runs the scoring call and renders the result.
 *
 * Both paths ask the same three questions first. Custom ideas used to skip
 * straight to scoring on the reasoning that there was "nothing to ask about",
 * which had it exactly backwards: a typed idea is the one we know nothing
 * about. The scorer then marked it down for the very context the flow had
 * declined to collect, which is how a proven business model came back at
 * 12/50 with "no user skills, time commitment, or budget are provided".
 */
export function ScoreRunner({
  ideaText,
  library,
}: {
  ideaText: string;
  library?: {
    id: string;
    name: string;
    description: string;
    difficulty: Difficulty;
    primarySkill: string | null;
  } | null;
}) {
  const [experience, setExperience] = React.useState<ExperienceLevel | null>(null);
  const [hours, setHours] = React.useState<number | null>(null);
  const [targetDays, setTargetDays] = React.useState<number>(14);
  const [status, setStatus] = React.useState<'gate' | 'loading' | 'done' | 'error'>('gate');
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (status === 'gate') return;
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [status]);

  async function run() {
    if (!experience || !hours || status === 'loading') return;
    setStatus('loading');
    setError(null);
    try {
      const response = await fetch('/api/l1/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: getSessionId(),
          ...(library ? { ideaLibraryId: library.id } : { idea: ideaText }),
          experienceLevel: experience,
          dailyHours: hours,
          dailyMinutes: hours * 60,
          targetDays,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(body.message ?? 'Scoring did not work just now.');
        setStatus('error');
        return;
      }

      setResult(await response.json());
      setStatus('done');
    } catch {
      setError('Check your connection and try again. Your answers are still here.');
      setStatus('error');
    }
  }

  if (status === 'gate') {
    const skillLabel = library?.primarySkill ?? 'this project';
    return (
      <div className="mx-auto max-w-[38rem]">
        <p className="eyebrow">Your sprint</p>
        <h1 className="display-lower mt-4 text-[2.25rem] font-serif">
          {library ? library.name : ideaText}
        </h1>
        {library && (
          <p className="mt-3 text-[1rem] leading-relaxed text-muted-foreground">
            {library.description}
          </p>
        )}
        <p className="mt-4 text-[0.875rem] text-muted-foreground">
          Choose your experience, deadline and daily time. We’ll use them to score how well this
          idea fits your schedule.
        </p>

        <fieldset className="mt-8">
          <legend className="eyebrow">1. How do you build?</legend>
          <div className="mt-3 grid gap-2.5">
            {(
              [
                ['NO_CODE_AI', 'Visual tools and AI', 'I build with tools like Lovable and Make.'],
                ['BEGINNER', 'Beginner', 'I adapt examples and follow tutorials.'],
                ['INTERMEDIATE', 'Intermediate', 'I can build and debug a working app on my own.'],
                ['ADVANCED', 'Advanced', 'I’ve shipped and maintained software for others.'],
              ] as const
            ).map(([level, title, body]) => (
              <OptionCard
                key={level}
                title={title}
                body={body}
                selected={experience === level}
                onClick={() => setExperience(level)}
              />
            ))}
          </div>
          {library?.primarySkill && (
            <p className="mt-3 text-sm text-muted-foreground">
              Main skill for this project · {skillLabel}
            </p>
          )}
        </fieldset>
        <fieldset className="mt-8">
          <legend className="eyebrow">2. How long is your sprint?</legend>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {(
              [
                [7, 'Test demand'],
                [14, 'Build a first version'],
                [30, 'Prepare for launch'],
              ] as const
            ).map(([days, body]) => (
              <OptionCard
                key={days}
                title={days + ' days'}
                body={body}
                selected={targetDays === days}
                onClick={() => setTargetDays(days)}
              />
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-8">
          <legend className="eyebrow">3. Time per day</legend>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {(
              [
                [2, '1–2 hours'],
                [4, '3–4 hours'],
                [6, '5+ hours'],
              ] as const
            ).map(([value, label]) => (
              <OptionCard
                key={value}
                title={label}
                selected={hours === value}
                onClick={() => setHours(value)}
              />
            ))}
          </div>
        </fieldset>
        <Button
          className="mt-8 w-full sm:w-auto"
          size="lg"
          disabled={!experience || !hours}
          onClick={run}
        >
          Score my idea
        </Button>
      </div>
    );
  }

  if (status === 'loading') {
    return (
      <div role="status">
        <h1 tabIndex={-1} className="sr-only">
          Scoring your idea
        </h1>
        <LoadingPanel
          className="py-16"
          title="Scoring your idea"
          steps={[
            'Checking whether this breaks into daily tasks with real deliverables.',
            'Weighing it against your skills, your hours and your budget.',
            'Looking for evidence anyone actually wants this.',
            'Working out whether it reaches something usable inside a sprint.',
            'Checking what happened to everyone who tried something like it.',
          ]}
        />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="max-w-[34rem] py-16">
        <h1 tabIndex={-1} className="display-lower text-[2rem]">
          We could not score that.
        </h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">{error}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={run}>Try again</Button>
          <Button variant="outline" asChild>
            <Link href="/ideas">Back to ideas</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!result) return null;

  return (
    <ScoreView
      scoreId={result.scoreId}
      scores={result.scores}
      total={result.total}
      interpretation={result.interpretation}
      warnings={result.warnings}
      source={result.source}
      degraded={result.degraded}
      ideaLabel={library?.name ?? ideaText}
    />
  );
}
