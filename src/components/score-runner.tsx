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
  const [targetDays, setTargetDays] = React.useState<number>(14);
  const [status, setStatus] = React.useState<'gate' | 'loading' | 'done' | 'error'>('gate');
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = React.useCallback(
    async (extra: {
      experienceLevel?: ExperienceLevel;
      dailyHours?: number;
      targetDays?: number;
      dailyMinutes?: number;
    } = {}) => {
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
    const skillLabel = library?.primarySkill ?? 'this project';
    return (
      <div className="max-w-[38rem]">
        <p className="eyebrow">Sprint Calibration</p>
        <h1 className="display-lower mt-4 text-[2.25rem] font-serif">{library ? library.name : ideaText}</h1>
        {library && (
          <p className="mt-3 text-[1rem] leading-relaxed text-muted-foreground">
            {library.description}
          </p>
        )}
        <p className="mt-4 text-[0.875rem] text-muted-foreground">
          Calibrate your AI builder profile and velocity before generating the execution score and day-by-day sprint plan.
        </p>

        {/* 1. Build & AI Stack */}
        <fieldset className="mt-8">
          <legend className="eyebrow">1. How you build & AI Stack</legend>
          <div className="mt-3 grid gap-2.5">
            {[
              {
                level: 'NO_CODE_AI' as ExperienceLevel,
                title: 'AI & Visual Tools (v0, Lovable, Bolt, Cursor, Make)',
                desc: 'You leverage modern generative tools to scaffold and ship without writing raw boilerplate by hand.',
              },
              {
                level: 'BEGINNER' as ExperienceLevel,
                title: 'Beginner Builder + AI Co-Pilot',
                desc: 'You prompt AI for code, inspect the outputs, modify components, and use tutorials to get unstuck.',
              },
              {
                level: 'INTERMEDIATE' as ExperienceLevel,
                title: 'Full-Stack Builder with AI Workflow',
                desc: 'You use Cursor / Claude Code to build full apps, integrate APIs, and ship production features rapidly.',
              },
              {
                level: 'ADVANCED' as ExperienceLevel,
                title: 'Senior Engineer / Architect with AI',
                desc: 'You build production architectures, optimize performance, and automate end-to-end delivery.',
              },
            ].map(({ level, title, desc }) => (
              <button
                key={level}
                type="button"
                aria-pressed={experience === level}
                onClick={() => setExperience(level)}
                className={cn(
                  'rounded-xl border p-4 text-left transition-all duration-300 hover:-translate-y-px',
                  experience === level
                    ? 'border-primary/50 bg-primary/10 text-foreground shadow-glow'
                    : 'border-border/70 hover:bg-muted/40 text-foreground',
                )}
              >
                <span className="block text-[0.9375rem] font-medium">{title}</span>
                <span
                  className={cn(
                    'mt-1 block text-[0.8125rem] leading-snug text-muted-foreground',
                    experience === level && 'text-foreground/80',
                  )}
                >
                  {desc}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[0.75rem] text-muted-foreground">
            Judged against {skillLabel}. The planner reaches for the AI tools that match your stack.
          </p>
        </fieldset>

        {/* 2. Target Velocity */}
        <fieldset className="mt-8">
          <legend className="eyebrow">2. Target Sprint Velocity</legend>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              { days: 7, label: '7 Days', title: 'Rapid Smoke Test', desc: 'Working landing page, live form/Stripe, first user outreach.' },
              { days: 14, label: '14 Days', title: 'Functional MVP', desc: 'Core product live, payment flow, initial distribution launch.' },
              { days: 30, label: '30 Days', title: 'Full Product Launch', desc: 'Polished features, multi-channel marketing, active acquisition.' },
            ].map((v) => (
              <button
                key={v.days}
                type="button"
                aria-pressed={targetDays === v.days}
                onClick={() => setTargetDays(v.days)}
                className={cn(
                  'rounded-xl border p-4 text-left transition-all duration-300 hover:-translate-y-px flex flex-col justify-between',
                  targetDays === v.days
                    ? 'border-primary/50 bg-primary/10 text-foreground shadow-glow'
                    : 'border-border/70 hover:bg-muted/40 text-foreground',
                )}
              >
                <div>
                  <span className="font-mono text-xs uppercase tracking-wider font-semibold text-primary">{v.label}</span>
                  <span className="mt-1 block text-[0.9375rem] font-medium">{v.title}</span>
                </div>
                <span className="mt-2 block text-[0.75rem] text-muted-foreground leading-snug">{v.desc}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {/* 3. Hours per day */}
        <fieldset className="mt-8">
          <legend className="eyebrow">3. Daily Time Investment</legend>
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            {[
              { value: 2, label: '1-2 hours', desc: 'Focused part-time' },
              { value: 4, label: '3-4 hours', desc: 'High momentum' },
              { value: 6, label: '5+ hours', desc: 'Full immersion' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={hours === option.value}
                onClick={() => setHours(option.value)}
                className={cn(
                  'rounded-xl border p-3.5 text-left transition-all duration-300 hover:-translate-y-px',
                  hours === option.value
                    ? 'border-primary/50 bg-primary/10 text-foreground shadow-glow'
                    : 'border-border/70 hover:bg-muted/40 text-foreground',
                )}
              >
                <span className="block text-[0.9375rem] font-medium">{option.label}</span>
                <span className="block text-[0.75rem] text-muted-foreground mt-0.5">{option.desc}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <Button
          className="mt-10 w-full sm:w-auto"
          size="lg"
          disabled={!experience || hours === null}
          onClick={() =>
            run({
              experienceLevel: experience!,
              dailyHours: hours!,
              targetDays,
              dailyMinutes: hours! * 60,
            })
          }
        >
          Score Idea & Build AI Sprint Plan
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
