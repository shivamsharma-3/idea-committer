'use client';

import * as React from 'react';
import Link from 'next/link';
import { ScoreView, type ScoreWarning } from './score-view';
import { Button } from '@/components/ui/button';
import { getSessionId } from '@/lib/session-id';
import { DIFFICULTY_LABEL } from '@/lib/ideas';
import type { Scores } from '@/lib/scoring';
import type { Difficulty } from '@prisma/client';
import { LoadingPanel } from '@/components/ui/loader';
import { cn } from '@/lib/utils';

type Result = {
  scoreId: string;
  scores: Scores;
  total: number;
  interpretation: string;
  warnings: ScoreWarning[];
  degraded: boolean;
};

/**
 * Runs the scoring call and renders the result.
 *
 * A library idea is pre-validated, so it only needs two extra answers before
 * scoring. A custom idea has nothing to ask about and scores immediately.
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
  const needsGate = Boolean(library);
  const [experience, setExperience] = React.useState<Difficulty | null>(null);
  const [hours, setHours] = React.useState<number | null>(null);
  const [status, setStatus] = React.useState<'gate' | 'loading' | 'done' | 'error'>(
    needsGate ? 'gate' : 'loading',
  );
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = React.useCallback(
    async (extra: { experienceLevel?: Difficulty; dailyHours?: number } = {}) => {
      setStatus('loading');
      setError(null);

      const response = await fetch('/api/l1/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: getSessionId(),
          ...(library ? { ideaLibraryId: library.id } : { idea: ideaText }),
          ...extra,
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
    },
    [ideaText, library],
  );

  // Custom ideas score on arrival; library ideas wait for the two answers.
  const started = React.useRef(false);
  React.useEffect(() => {
    if (needsGate || started.current) return;
    started.current = true;
    void run();
  }, [needsGate, run]);

  if (status === 'gate' && library) {
    const skillLabel = library.primarySkill ?? 'this kind of work';
    return (
      <div className="max-w-[34rem]">
        <p className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
          Before we score it
        </p>
        <h1 className="display mt-2 text-[1.75rem] leading-tight">{library.name}</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
          {library.description}
        </p>
        <p className="mt-4 text-[0.875rem] text-muted-foreground">
          This one is already validated, so we only need two things about you. Both feed straight
          into the plan, so answer them the way things actually are.
        </p>

        <fieldset className="mt-8">
          <legend className="text-[0.9375rem] font-medium">
            Your experience with {skillLabel}
          </legend>
          <div className="mt-3 grid gap-2">
            {(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as Difficulty[]).map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={experience === level}
                onClick={() => setExperience(level)}
                className={cn(
                  'rounded-lg border px-4 py-3 text-left text-[0.9375rem]',
                  'transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
                  'hover:-translate-y-px active:translate-y-0 active:scale-[0.99]',
                  experience === level
                    ? 'border-primary bg-primary/5 shadow-glow'
                    : 'border-border hover:border-foreground/25 hover:bg-muted',
                )}
              >
                {DIFFICULTY_LABEL[level]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-7">
          <legend className="text-[0.9375rem] font-medium">Hours a day you can give it</legend>
          <div className="mt-3 grid gap-2">
            {[
              { value: 2, label: '1-2 hours' },
              { value: 4, label: '3-4 hours' },
              { value: 6, label: '5+ hours' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={hours === option.value}
                onClick={() => setHours(option.value)}
                className={cn(
                  'rounded-lg border px-4 py-3 text-left text-[0.9375rem]',
                  'transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
                  'hover:-translate-y-px active:translate-y-0 active:scale-[0.99]',
                  hours === option.value
                    ? 'border-primary bg-primary/5 shadow-glow'
                    : 'border-border hover:border-foreground/25 hover:bg-muted',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <Button
          className="mt-8"
          disabled={!experience || hours === null}
          onClick={() =>
            run({ experienceLevel: experience!, dailyHours: hours! })
          }
        >
          Score it
        </Button>
      </div>
    );
  }

  if (status === 'loading') {
    return (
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
    );
  }

  if (status === 'error') {
    return (
      <div className="max-w-[34rem] py-16">
        <h1 className="display text-[1.75rem] leading-tight">We could not score that.</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">{error}</p>
        <div className="mt-6 flex gap-3">
          <Button onClick={() => run()}>Try again</Button>
          <Button variant="outline" asChild>
            <Link href="/">Back to ideas</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!result) return null;

  return (
    <ScoreView
      scores={result.scores}
      total={result.total}
      interpretation={result.interpretation}
      warnings={result.warnings}
      degraded={result.degraded}
      ideaLabel={library?.name ?? ideaText}
    />
  );
}
