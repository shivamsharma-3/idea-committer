'use client';

import * as React from 'react';
import Link from 'next/link';
import { ScoreView, type ScoreWarning } from './score-view';
import { Button } from '@/components/ui/button';
import { getSessionId } from '@/lib/session-id';
import type { Scores, ScoreSource } from '@/lib/scoring';
import {
  EXPERIENCE_HELP,
  EXPERIENCE_LABEL,
  EXPERIENCE_LEVELS,
  type ExperienceLevel,
} from '@/lib/experience';
import type { Difficulty } from '@prisma/client';
import { LoadingPanel } from '@/components/ui/loader';
import { cn } from '@/lib/utils';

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
 * Both paths ask the same two questions first. Custom ideas used to skip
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
  const [status, setStatus] = React.useState<'gate' | 'loading' | 'done' | 'error'>('gate');
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = React.useCallback(
    async (extra: { experienceLevel?: ExperienceLevel; dailyHours?: number } = {}) => {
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

  if (status === 'gate') {
    const skillLabel = library?.primarySkill ?? 'this kind of work';
    return (
      <div className="max-w-[34rem]">
        <p className="eyebrow">Before we score it</p>
        <h1 className="display-lower mt-4 text-[2rem]">{library ? library.name : ideaText}</h1>
        {library && (
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
            {library.description}
          </p>
        )}
        <p className="mt-4 text-[0.875rem] text-muted-foreground">
          Two things about you before we score it. Both change the score and both feed straight
          into the plan, so answer them the way things actually are.
        </p>

        <fieldset className="mt-8">
          <legend className="eyebrow">How you build</legend>
          <div className="mt-3 grid gap-2">
            {EXPERIENCE_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={experience === level}
                onClick={() => setExperience(level)}
                className={cn(
                  'rounded-xl border px-4 py-3 text-left transition-all duration-300 hover:-translate-y-px',
                  experience === level
                    ? 'border-transparent bg-gradient-to-br from-primary to-primary text-primary-foreground shadow-glow'
                    : 'hover:bg-muted',
                )}
              >
                <span className="block text-[0.9375rem]">{EXPERIENCE_LABEL[level]}</span>
                <span
                  className={cn(
                    'mt-0.5 block text-[0.8125rem] leading-snug',
                    experience === level ? 'text-primary-foreground/75' : 'text-muted-foreground',
                  )}
                >
                  {EXPERIENCE_HELP[level]}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[0.75rem] text-muted-foreground">
            Building with AI is its own route, not a lesser one. It changes which tools the plan
            reaches for, not how much it asks of you. Judged against {skillLabel}.
          </p>
        </fieldset>

        <fieldset className="mt-7">
          <legend className="eyebrow">Hours a day you can give it</legend>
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
                  'rounded-xl border px-4 py-3.5 text-left text-[0.9375rem] transition-all duration-300 hover:-translate-y-px',
                  hours === option.value
                    ? 'border-transparent bg-gradient-to-br from-primary to-primary text-primary-foreground shadow-glow'
                    : 'hover:bg-muted',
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
        <h1 className="display-lower text-[2rem]">We could not score that.</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">{error}</p>
        <div className="mt-6 flex gap-3">
          <Button onClick={() => run()}>Try again</Button>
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
