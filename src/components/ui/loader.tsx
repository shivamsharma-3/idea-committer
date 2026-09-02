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
 * doing the one thing it is for. It replaced three rotating rings, which read
 * as a generic spinner and said nothing about this product in particular.
 *
 * It has two modes, and the difference matters:
 *
 *   indeterminate  the sand drains, the glass turns, it drains again. Honest
 *                  about knowing nothing except that work is happening.
 *   determinate    given `value`, the lower chamber fills to exactly that
 *                  fraction and stops. Plan generation genuinely knows it has
 *                  written 20 of 38 days, and a shape that tells you so beats
 *                  a spinner that cannot.
 *
 * Nothing here invents progress. A determinate fill appears only when a real
 * fraction is passed in.
 */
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

  // The glass, matching the proportions of the header mark so the two read as
  // the same object.
  const stroke = 'currentColor';

  return (
    <div
      className={cn('relative shrink-0 text-primary', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={
        determinate ? `${Math.round(fill * 100)} percent complete` : 'Working'
      }
    >
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        fill="none"
        style={
          determinate
            ? undefined
            : {
                transformOrigin: '50% 50%',
                animation: 'hourglass-turn 5.6s var(--ease-in-out) infinite',
              }
        }
      >
        <defs>
          {/* Clips the sand to the inside of each chamber, so a rectangle
              scaled on the y axis reads as a sand level rather than a bar. */}
          {/* Upper chamber only: down the left funnel to the neck, back up
              the right. Spanning both chambers here filled the whole glass
              and the thing read as a solid silhouette. */}
          <clipPath id="ic-glass-top">
            <path d="M18.4 14 C18.4 19.2 24 22.5 24 24 C24 22.5 29.6 19.2 29.6 14 Z" />
          </clipPath>
          {/* Lower chamber only: out from the neck to the base. */}
          <clipPath id="ic-glass-bottom">
            <path d="M24 24 C24 25.5 18.4 28.8 18.4 34 H29.6 C29.6 28.8 24 25.5 24 24 Z" />
          </clipPath>
        </defs>

        {/* The ring, and an arc sweeping around it.

            The arc is what carries "still working" when the sand is showing a
            real progress level and is therefore, correctly, motionless. Without
            it a determinate hourglass sits perfectly still for the minute
            between one batch landing and the next, and reads as frozen. */}
        <circle cx="24" cy="24" r="20" stroke={stroke} strokeWidth="1.4" opacity="0.28" />
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke={stroke}
          strokeWidth="1.4"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="0.16 0.84"
          opacity="0.85"
          style={{
            transformOrigin: '50% 50%',
            animation: 'ring-sweep 2.8s linear infinite',
          }}
        />

        {/* Plates. */}
        <path
          d="M16.5 14 H31.5 M16.5 34 H31.5"
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinecap="round"
        />

        {/* Upper chamber: drains. */}
        <g clipPath="url(#ic-glass-top)">
          <rect
            x="17"
            y="14"
            width="14"
            height="20"
            fill={stroke}
            opacity="0.9"
            style={{
              transformOrigin: '50% 24px',
              transform: determinate ? `scaleY(${1 - fill})` : undefined,
              transition: determinate ? 'transform 700ms var(--ease-out-expo)' : undefined,
              animation: determinate
                ? undefined
                : 'sand-drain 4.9s var(--ease-in-out) infinite',
            }}
          />
        </g>

        {/* Lower chamber: fills. Anchored to the base, so it rises. */}
        <g clipPath="url(#ic-glass-bottom)">
          <rect
            x="17"
            y="24"
            width="14"
            height="10"
            fill={stroke}
            style={{
              transformOrigin: '50% 34px',
              transform: determinate ? `scaleY(${fill})` : undefined,
              transition: determinate ? 'transform 700ms var(--ease-out-expo)' : undefined,
              animation: determinate
                ? undefined
                : 'sand-fill 4.9s var(--ease-in-out) infinite',
            }}
          />
        </g>

        {/* The glass itself, drawn over the sand so the sand sits inside it. */}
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

        {/* Grains mid-fall, offset in time so the neck reads as a stream
            rather than a metronome. */}
        {(!determinate || fill < 1) && (
          <g>
            {[0, 0.4, 0.8, 1.2].map((delay, index) => (
              <circle
                key={index}
                cx="24"
                cy="25.2"
                r="0.85"
                fill={stroke}
                style={{
                  animation: `sand-fall 1.6s linear ${delay}s infinite`,
                  ['--fall' as string]: '7.4px',
                }}
              />
            ))}
          </g>
        )}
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
