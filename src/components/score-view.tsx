'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { RadarPentagon } from './radar-pentagon';
import { Button } from '@/components/ui/button';
import {
  DIMENSIONS,
  DIMENSION_HELP,
  DIMENSION_LABELS,
  WARN_THRESHOLD,
  band,
  type Dimension,
  type Scores,
  type ScoreSource,
} from '@/lib/scoring';

export type ScoreWarning = { dimension: Dimension; concern: string; suggestion: string };

/**
 * Screen 2's result.
 *
 * The interpretation is shown as written by the scorer, including when it says
 * "pick something else". Softening a low score here would make the number
 * decorative, and the number is the only honest thing on the page.
 */
export function ScoreView({
  scoreId,
  scores,
  total,
  interpretation,
  warnings,
  degraded,
  source,
  ideaLabel,
}: {
  scoreId?: string;
  scores: Scores;
  total: number;
  interpretation: string;
  warnings: ScoreWarning[];
  degraded?: boolean;
  source?: ScoreSource;
  ideaLabel: string;
}) {
  const router = useRouter();
  const [starting, setStarting] = React.useState(false);

  const weakest = warnings[0]?.dimension ?? null;
  const verdict = band(total);

  return (
    <div>
      <p className="eyebrow">Your idea</p>
      <h1 className="display-lower mt-4 max-w-[26ch] text-balance text-[clamp(1.75rem,4.5vw,2.75rem)]">
        {ideaLabel}
      </h1>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:gap-12">
        <div>
          <RadarPentagon scores={scores} lowlight={weakest} />
        </div>

        <div>
          <p className="eyebrow">Overall</p>
          <p className="display mt-2 text-[4.5rem] leading-none text-rich">
            {total}
            <span className="text-[1.75rem] text-muted-foreground">/50</span>
          </p>

          <p className="mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
            {interpretation}
          </p>

          {source === 'partial' ? (
            <p className="mt-4 text-[0.8125rem] text-muted-foreground/80">
              Clarity, market, and speed scored with the model; fit and risk estimated from rules.
            </p>
          ) : source === 'heuristic' || (degraded && !source) ? (
            <p className="mt-4 text-[0.8125rem] text-muted-foreground/80">
              Scored without the model, so this is a rough read.
            </p>
          ) : null}
        </div>
      </div>

      {/* ---- Per-dimension detail ---------------------------------------- */}
      <section className="mt-14">
        <p className="eyebrow">The five dimensions</p>
        <dl className="mt-5 space-y-2">
          {DIMENSIONS.map((key) => (
            <div key={key} className="card-rich flex items-baseline gap-4 p-4">
              <dt className="flex-1">
                <span className="text-[0.9375rem]">{DIMENSION_LABELS[key]}</span>
                <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">
                  {DIMENSION_HELP[key]}
                </span>
              </dt>
              <dd
                className={
                  scores[key] < WARN_THRESHOLD
                    ? 'stat text-[1.5rem] text-destructive'
                    : 'stat text-[1.5rem]'
                }
              >
                {scores[key]}
                <span className="text-[0.875rem] text-muted-foreground">/10</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ---- Warnings ----------------------------------------------------- */}
      {warnings.length > 0 && (
        <section className="mt-8 space-y-3">
          {warnings.map((warning) => (
            <div
              key={warning.dimension}
              className="rounded-xl border-l-2 border-clay bg-clay/[0.06] p-4"
            >
              <p className="flex items-center gap-2 text-[0.875rem] font-medium">
                <AlertTriangle className="size-4 text-clay" />
                {DIMENSION_LABELS[warning.dimension]} scored {scores[warning.dimension]}/10
              </p>
              <p className="mt-1.5 text-[0.875rem] leading-relaxed text-muted-foreground">
                {warning.concern}
              </p>
              <p className="mt-1.5 text-[0.875rem] leading-relaxed">{warning.suggestion}</p>
            </div>
          ))}
        </section>
      )}

      {/* ---- CTA ---------------------------------------------------------- */}
      <section className="mt-14">
        <p className="max-w-[42rem] text-[1.0625rem] leading-relaxed">
          Your idea scored <span className="tabular-nums">{total}</span>/50.{' '}
          {verdict === 'poor'
            ? 'The numbers say pick something else. If you build it anyway, the plan will be built around the weak spots.'
            : 'Ready for a day-by-day plan with proof required on every day?'}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            disabled={starting}
            onClick={() => {
              setStarting(true);
              const dest = scoreId
                ? `/setup?score=${encodeURIComponent(scoreId)}`
                : '/setup';
              router.push(dest);
            }}
          >
            {starting ? 'One moment' : 'Start my sprint'}
          </Button>
          <Button variant="quiet" onClick={() => router.push('/ideas')}>
            Pick a different idea
          </Button>
        </div>
      </section>
    </div>
  );
}
