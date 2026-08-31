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
 * Three rings on separate axes, rotating at different rates. Reads as a solid
 * object turning rather than a spinner, which is the point: something is being
 * assembled, not merely loading.
 */
export function Orbit({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size, perspective: size * 3 }}
      aria-hidden
    >
      <div
        className="absolute inset-0"
        style={{ transformStyle: 'preserve-3d', animation: 'orbit 9s linear infinite' }}
      >
        {[
          { rx: 68, ry: 0, dur: '2.4s', opacity: 0.9 },
          { rx: 0, ry: 66, dur: '3.2s', opacity: 0.55 },
          { rx: 44, ry: 44, dur: '4.6s', opacity: 0.35 },
        ].map((ring, index) => (
          <span
            key={index}
            className="absolute inset-0 rounded-full border border-primary"
            style={{
              transform: `rotateX(${ring.rx}deg) rotateY(${ring.ry}deg)`,
              opacity: ring.opacity,
              animation: `orbit ${ring.dur} cubic-bezier(0.65, 0, 0.35, 1) infinite`,
            }}
          />
        ))}
      </div>

      {/* The still centre. Gives the eye somewhere to rest. */}
      <span
        className="absolute left-1/2 top-1/2 block rounded-full bg-primary"
        style={{
          width: size * 0.1,
          height: size * 0.1,
          marginLeft: size * -0.05,
          marginTop: size * -0.05,
          animation: 'breathe 2.6s cubic-bezier(0.65, 0, 0.35, 1) infinite',
        }}
      />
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
      className={cn('text-[0.9375rem] text-muted-foreground', className)}
      style={{ animation: 'fade-up var(--dur-slow) var(--ease-out-expo) both' }}
      aria-live="polite"
    >
      {steps[index]}
    </p>
  );
}

/**
 * The full waiting panel: orbit, title, cycling detail, bar.
 * Used by scoring, idea generation and plan generation.
 */
export function LoadingPanel({
  title,
  steps,
  interval,
  className,
}: {
  title: string;
  steps: string[];
  interval?: number;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-col items-center py-10 text-center', className)}
      aria-busy="true"
    >
      <Orbit />
      <p
        className="display mt-7 text-[1.375rem] leading-snug"
        style={{ animation: 'fade-up var(--dur-slow) var(--ease-out-expo) both' }}
      >
        {title}
      </p>
      <div className="mt-2 min-h-[3rem] max-w-[30rem]">
        <LoadingSteps steps={steps} interval={interval} />
      </div>
      <IndeterminateBar className="mt-4 max-w-[16rem]" />
    </div>
  );
}

/** Content-shaped skeleton. Matches the layout it replaces, so nothing jumps. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('shimmer rounded-md', className)} />;
}
