'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * The waiting states.
 *
 * These calls take real time - eight seconds to score, minutes to plan - and a
 * static line of text for that long reads as a hang. Two things fix it: a mark
 * that is visibly alive, and copy that changes so the wait has a shape.
 *
 * Nothing here reports fake progress. A determinate bar that we cannot
 * actually measure is a lie, and users learn to distrust it.
 */

/**
 * The hourglass.
 *
 * This product's mark is an hourglass and its subject is a fixed window of
 * time with work accumulating inside it, so the waiting state is the mark
 * doing the one thing it is for.
 *
 * It behaves like real sand rather than like a progress bar wearing a costume:
 *
 *   upper chamber   a flat surface DROPPING towards the neck. Drawn as a tall
 *                   rectangle clipped to the funnel and slid down, because
 *                   scaling the sand squashed it and read as shrinking.
 *   lower chamber   a cone PILING UP from the base, clipped to the chamber so
 *                   it squares off at the corners only once it is deep enough.
 *                   A rising flat level looked like a glass filling with water.
 *   the neck        a continuous stream, staggered so it is not a metronome.
 *   the turn        held until the sand has run, then half a revolution.
 *
 * Two modes, and the difference matters:
 *
 *   indeterminate   the sand runs, the glass turns, it runs again. Honest
 *                   about knowing nothing except that work is happening.
 *   determinate     given `value`, the level and the pile are set to exactly
 *                   that fraction and stay there. Plan generation genuinely
 *                   knows it has written 20 of 38 days, and a shape that tells
 *                   you so beats a spinner that cannot.
 *
 * Nothing here invents progress: the fill only ever comes from a real number.
 * The motion that says "still working" - the stream and the ring's sweep -
 * lives on the parts that are not claiming to measure anything, so a
 * determinate glass is never mistaken for a frozen one.
 */

/** How far the upper sand slides, in viewBox units, to empty completely. */
const DROP = 10.6;

/** One full run of the sand. The turn is the last sixth of it. */
const CYCLE = '7s';

export function Hourglass({
  size = 76,
  value,
  className,
}: {
  size?: number;
  /** 0-1. Omit for indeterminate. */
  value?: number;
  className?: string;
}) {
  const determinate = typeof value === 'number' && Number.isFinite(value);
  const fill = determinate ? Math.min(1, Math.max(0, value)) : 0;
  const stroke = 'currentColor';

  // SVG transforms need an explicit box, or percentages and lengths are
  // resolved against the element rather than the viewBox and everything lands
  // in the wrong place.
  const box = { transformBox: 'view-box', transformOrigin: '24px 34px' } as const;

  return (
    <div
      className={cn('relative shrink-0 text-primary', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={determinate ? `${Math.round(fill * 100)} percent complete` : 'Working'}
    >
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
        <defs>
          {/* Upper chamber: down the left funnel to the neck, back up the right. */}
          <clipPath id="ic-glass-top">
            <path d="M18.4 14 C18.4 19.2 24 22.5 24 24 C24 22.5 29.6 19.2 29.6 14 Z" />
          </clipPath>
          {/* Lower chamber: out from the neck to the base. */}
          <clipPath id="ic-glass-bottom">
            <path d="M24 24 C24 25.5 18.4 28.8 18.4 34 H29.6 C29.6 28.8 24 25.5 24 24 Z" />
          </clipPath>
        </defs>

        {/* The ring, and an arc sweeping it.

            The arc carries "still working" when the sand is showing a real
            progress level and is therefore, correctly, motionless. */}
        <circle cx="24" cy="24" r="20" stroke={stroke} strokeWidth="1.4" opacity="0.28" />
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke={stroke}
          strokeWidth="1.4"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="0.14 0.86"
          opacity="0.8"
          style={{
            transformBox: 'view-box',
            transformOrigin: '24px 24px',
            animation: 'ring-sweep 3s linear infinite',
          }}
        />

        {/* Everything that turns. */}
        <g
          style={{
            transformBox: 'view-box',
            transformOrigin: '24px 24px',
            animation: determinate ? undefined : `hourglass-turn ${CYCLE} linear infinite`,
          }}
        >
          {/* Plates. */}
          <path
            d="M16.5 14 H31.5 M16.5 34 H31.5"
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinecap="round"
          />

          {/* Upper sand: a flat surface dropping towards the neck. */}
          <g clipPath="url(#ic-glass-top)">
            <rect
              x="16"
              y="14"
              width="16"
              height="24"
              fill={stroke}
              style={{
                transformBox: 'view-box',
                transformOrigin: '24px 14px',
                transform: determinate ? `translateY(${(DROP * fill).toFixed(2)}px)` : undefined,
                transition: determinate ? 'transform 600ms var(--ease-out-expo)' : undefined,
                animation: determinate ? undefined : `sand-level-drop ${CYCLE} linear infinite`,
              }}
            />
          </g>

          {/* Lower sand: a cone piling up from the base. */}
          <g clipPath="url(#ic-glass-bottom)">
            <path
              d="M11 34 L24 19.6 L37 34 Z"
              fill={stroke}
              style={{
                ...box,
                transform: determinate ? `scaleY(${Math.max(0.02, fill).toFixed(3)})` : undefined,
                transition: determinate ? 'transform 600ms var(--ease-out-expo)' : undefined,
                animation: determinate ? undefined : `sand-pile-grow ${CYCLE} linear infinite`,
              }}
            />
          </g>

          {/* The glass, over the sand so the sand sits inside it. */}
          <path
            d="M18.4 14 C18.4 19.2 24 22.5 24 24 C24 25.5 18.4 28.8 18.4 34"
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M29.6 14 C29.6 19.2 24 22.5 24 24 C24 25.5 29.6 28.8 29.6 34"
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* The stream. Runs whenever there is anything left to fall. */}
          {(!determinate || fill < 1) && (
            <g>
              <rect x="23.65" y="24.4" width="0.7" height="8.4" fill={stroke} opacity="0.22" />
              {[0, 0.34, 0.68, 1.02].map((delay, index) => (
                <circle
                  key={index}
                  cx="24"
                  cy="24.9"
                  r="0.8"
                  fill={stroke}
                  style={{
                    animation: `sand-fall 1.36s linear ${delay}s infinite`,
                    ['--fall' as string]: '7.8px',
                  }}
                />
              ))}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}

/** An indeterminate bar that never pretends to know a percentage. */
export function IndeterminateBar({ className }: { className?: string }) {
  return (
    <div
      className={cn('h-px w-full overflow-hidden bg-border', className)}
      role="progressbar"
      aria-label="Working"
    >
      <div
        className="h-full w-full bg-primary"
        style={{
          animation: 'progress-indeterminate 1.9s cubic-bezier(0.65, 0, 0.35, 1) infinite',
        }}
      />
    </div>
  );
}

/**
 * Cycles through the real stages of the work. Each line is something that is
 * actually happening, in order, so the wait becomes legible instead of blank.
 */
export function LoadingSteps({
  steps,
  interval = 2600,
  className,
}: {
  steps: string[];
  interval?: number;
  className?: string;
}) {
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    if (steps.length <= 1) return;
    // Holds on the final line rather than looping back to the start, which
    // would suggest the work restarted.
    const timer = setInterval(() => {
      setIndex((current) => (current < steps.length - 1 ? current + 1 : current));
    }, interval);
    return () => clearInterval(timer);
  }, [steps.length, interval]);

  return (
    <p
      key={index}
      className={cn('text-balance text-[0.9375rem] leading-relaxed text-muted-foreground', className)}
      style={{ animation: 'fade-up var(--dur-slow) var(--ease-out-expo) both' }}
      aria-live="polite"
    >
      {steps[index]}
    </p>
  );
}

/**
 * The full waiting panel.
 *
 * `progress` is optional and only passed when the caller genuinely knows one.
 * When it is, the hourglass fills to match and the count is stated in words -
 * "20 of 38 days written" is the difference between waiting and watching.
 */
export function LoadingPanel({
  title,
  steps,
  interval,
  progress,
  className,
}: {
  title: string;
  steps: string[];
  interval?: number;
  progress?: { done: number; total: number } | null;
  className?: string;
}) {
  const known = progress && progress.total > 0;
  const fraction = known ? progress.done / progress.total : undefined;

  return (
    <div
      className={cn('flex flex-col items-center px-4 py-10 text-center', className)}
      aria-busy="true"
    >
      <Hourglass value={fraction} />

      <p
        className="display mt-7 text-balance text-[1.375rem] leading-snug"
        style={{ animation: 'fade-up var(--dur-slow) var(--ease-out-expo) both' }}
      >
        {title}
      </p>

      {known && (
        <p className="stat mt-2.5 text-[0.8125rem] text-muted-foreground" aria-live="polite">
          <span className="text-foreground">{progress.done}</span> of {progress.total} days
          written
        </p>
      )}

      {/* w-full with a max, not a bare max: without the w-full a long line
          sizes to its content and runs past a narrow viewport. */}
      <div className="mt-2 min-h-[3.25rem] w-full max-w-[34rem]">
        <LoadingSteps steps={steps} interval={interval} />
      </div>

      <IndeterminateBar className="mt-3 w-full max-w-[16rem]" />
    </div>
  );
}

/** Content-shaped skeleton. Matches the layout it replaces, so nothing jumps. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('shimmer rounded-md', className)} />;
}
