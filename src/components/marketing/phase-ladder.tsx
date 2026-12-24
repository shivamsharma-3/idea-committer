import * as React from 'react';
import { Phase } from '@prisma/client';
import { MAX_SPRINT_DAYS, MIN_SPRINT_DAYS, PHASE_LABEL, PHASE_ORDER, rulesFor } from '@/lib/phases';

/**
 * The graduated-brutality curve, laid out as a ladder rather than a chart.
 *
 * This replaced an area chart with a smooth intensity curve and a list of
 * phase rules stacked underneath it. The curve's height was invented - there
 * is no "intensity" quantity in the engine to plot - so the only real datum in
 * the whole drawing was the width of each band, which a curve is a poor way to
 * show. Squeezed into a five-column aside it also ran far taller than the two
 * paragraphs beside it, which is what made the section look unbalanced.
 *
 * So: the bar IS the data. Each segment's width is that phase's share of the
 * plan, escalation reads left to right in both width and weight, and the four
 * columns beneath carry the rules at a size you can actually read.
 *
 * Every number comes from `rulesFor` and the phase bounds in phases.ts, so
 * this cannot claim a rule the product does not enforce.
 */

/** Share of the plan's tasks, matching PHASE_BOUNDS in phases.ts. */
const SHARE: Record<Phase, number> = {
  HONEYMOON: 10,
  BUILDING: 20,
  GRIND: 45,
  FINISH_LINE: 25,
};

/** Weight of each band. Escalation, in one axis. */
const TONE: Record<Phase, string> = {
  HONEYMOON: 'bg-primary/15',
  BUILDING: 'bg-primary/40',
  GRIND: 'bg-ochre/45',
  FINISH_LINE: 'bg-ochre/80',
};

const CHARACTER: Record<Phase, string> = {
  HONEYMOON: 'Tiny tasks, neutral tone. Nothing is demanded yet.',
  BUILDING: 'Real development. Proof must match the deliverable it claims.',
  GRIND: 'The hardest stretch, and the longest. Test and refine your work.',
  FINISH_LINE: 'Acquisition only. Building has stopped and no skips remain.',
};

const STRICTNESS: Record<string, string> = {
  lenient: 'Approve if roughly right',
  standard: 'Must match the deliverable',
  exact: 'Must match exactly',
  'evidence-required': 'Must be published and public',
};

/** Written from the rules so the wording cannot drift from the engine. */
function missCost(phase: Phase) {
  const rules = rulesFor(phase);
  if (!Number.isFinite(rules.missesBeforeFailure)) {
    return `${rules.missesBeforeReview} misses opens a review`;
  }
  return `${rules.missesBeforeReview} opens a review, ${rules.missesBeforeFailure} ends it`;
}

export function PhaseLadder() {
  return (
    <div>
      {/* ---- The bar. Widths are the shares. ---- */}
      <div className="flex h-14 w-full overflow-hidden rounded-lg border border-border">
        {PHASE_ORDER.map((phase, index) => (
          <div
            key={phase}
            /*
              `flex: <share> 1 0%`, not `flex-grow`. With the default
              `flex-basis: auto` each segment starts at its label's width and
              only the LEFTOVER space is shared out, which rendered the bands
              at 11.4/20.5/43.0/25.0 - a bar misstating the very numbers it
              exists to show. A zero basis makes the widths exactly the shares.
            */
            style={{ flex: `${SHARE[phase]} 1 0%`, ...({ '--i': index } as React.CSSProperties) }}
            className={`grow-on-view relative flex items-center justify-center overflow-hidden border-r border-background/40 last:border-r-0 ${TONE[phase]}`}
          >
            {/* At 10% of a phone's width there is no room for a label, and the
                column below states the share anyway. */}
            <span
              className={`stat hidden text-[0.75rem] sm:inline ${phase === 'FINISH_LINE' ? 'text-black' : 'text-foreground'}`}
            >
              {SHARE[phase]}%
            </span>
          </div>
        ))}
      </div>

      {/* ---- What the bar is measuring. ---- */}
      <div className="mt-2.5 flex items-baseline justify-between font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
        <span>Day 1</span>
        <span>Share of the plan</span>
        <span>
          Day {MIN_SPRINT_DAYS}&ndash;{MAX_SPRINT_DAYS}
        </span>
      </div>

      {/* ---- The rules, one column per phase. ---- */}
      <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {PHASE_ORDER.map((phase, index) => (
          <div key={phase} className="flex flex-col bg-card p-5">
            <div className="flex items-baseline gap-2.5">
              <span className="stat text-[0.75rem] text-muted-foreground">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3 className="display-lower text-[1.0625rem]">{PHASE_LABEL[phase]}</h3>
            </div>

            <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
              {CHARACTER[phase]}
            </p>

            {/*
              On a phone the three rows below become one line.

              Stacked, the four cards ran to 1,200px on a 375px screen and the
              section to 1,852px, which is two and a half screens of scrolling
              for four facts. The facts are worth keeping; the layout that
              spent a screen on each of them was not.
            */}
            <p className="stat mt-3 text-[0.6875rem] leading-relaxed text-muted-foreground sm:hidden">
              {SHARE[phase]}% of tasks · {STRICTNESS[rulesFor(phase).proofStrictness]} ·{' '}
              {missCost(phase)}
            </p>

            <dl className="mt-5 hidden space-y-3 border-t border-border/60 pt-4 sm:block">
              <div>
                <dt className="eyebrow-muted">Share of plan</dt>
                <dd className="stat mt-1 text-[0.8125rem]">{SHARE[phase]}% of tasks</dd>
              </div>
              <div>
                <dt className="eyebrow-muted">Proof</dt>
                <dd className="mt-1 text-[0.8125rem] leading-snug">
                  {STRICTNESS[rulesFor(phase).proofStrictness]}
                </dd>
              </div>
              <div>
                <dt className="eyebrow-muted">A missed day</dt>
                <dd className="mt-1 text-[0.8125rem] leading-snug">{missCost(phase)}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
