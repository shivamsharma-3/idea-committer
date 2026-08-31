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
  scores,
  total,
  interpretation,
  warnings,
  degraded,
  ideaLabel,
}: {
  scores: Scores;
  total: number;
  interpretation: string;
  warnings: ScoreWarning[];
  degraded?: boolean;
  ideaLabel: string;
}) {
  const router = useRouter();
  const [starting, setStarting] = React.useState(false);

  const weakest = warnings[0]?.dimension ?? null;
  const verdict = band(total);

  return (
    <div>
      <p className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
        Your idea
      </p>
      <h1 className="display mt-2 max-w-[32ch] text-balance text-[1.75rem] leading-tight sm:text-[2.125rem]">
        {ideaLabel}
      </h1>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:gap-12">
        <div>
          <RadarPentagon scores={scores} lowlight={weakest} />
        </div>

        <div>
          <p className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
            Overall
          </p>
          <p className="mt-1 font-serif text-[3rem] leading-none tabular-nums">
            {total}
            <span className="text-[1.5rem] text-muted-foreground">/50</span>
          </p>

          <p className="mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
            {interpretation}
          </p>

          {degraded && (
            <p className="mt-4 text-[0.8125rem] text-muted-foreground/80">
              Scored without the model, so this is a rough read.
            </p>
          )}
        </div>
      </div>

      {/* ---- Per-dimension detail ---------------------------------------- */}
      <section className="hairline mt-12 pt-8">
        <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          The five dimensions
        </h2>
        <dl className="mt-4 divide-y divide-border/70">
          {DIMENSIONS.map((key) => (
            <div key={key} className="flex items-baseline gap-4 py-3">
              <dt className="flex-1">
                <span className="text-[0.9375rem]">{DIMENSION_LABELS[key]}</span>
                <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">
                  {DIMENSION_HELP[key]}
                </span>
              </dt>
              <dd
                className={
                  scores[key] < WARN_THRESHOLD
                    ? 'font-serif text-[1.25rem] tabular-nums text-destructive'
                    : 'font-serif text-[1.25rem] tabular-nums'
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
              className="rounded-lg border border-destructive/35 bg-destructive/[0.04] p-4"
            >
              <p className="flex items-center gap-2 text-[0.875rem] font-medium">
                <AlertTriangle className="size-4 text-destructive" />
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
      <section className="hairline mt-12 pt-8">
        <p className="max-w-[42rem] text-[1.0625rem] leading-relaxed">
          Your idea scored <span className="tabular-nums">{total}</span>/50.{' '}
          {verdict === 'poor'
            ? 'The numbers say pick something else, and you can. If you want to build it anyway, the plan will be built around the weak spots rather than around the hope they go away.'
            : 'Ready to build it with a day-by-day plan, a deliverable attached to every day, and proof required before the next one unlocks?'}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            disabled={starting}
            onClick={() => {
              setStarting(true);
              router.push('/register');
            }}
          >
            {starting ? 'One moment' : 'I am not a quitter — start my sprint'}
          </Button>
          <Button variant="quiet" onClick={() => router.push('/')}>
            Pick a different idea
          </Button>
        </div>
      </section>
    </div>
  );
}
