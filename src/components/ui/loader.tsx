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
 * A square reticle that steps 90 degrees at a time rather than spinning
 * smoothly. Discrete movement reads as a machine working through something;
 * a smooth spinner reads as waiting. The distinction matters when the wait is
 * minutes long.
 */
export function Reticle({ size = 56, className }: { size?: number; className?: string }) {
  const bracket = 'absolute h-3 w-3 border-primary';
  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size, animation: 'step-rotate 2.4s steps(1) infinite' }}
      aria-hidden
    >
      <span className={cn(bracket, 'left-0 top-0 border-l-2 border-t-2')} />
      <span className={cn(bracket, 'right-0 top-0 border-r-2 border-t-2')} />
      <span className={cn(bracket, 'bottom-0 right-0 border-b-2 border-r-2')} />
      <span className={cn(bracket, 'bottom-0 left-0 border-b-2 border-l-2')} />
      <span
        className="absolute left-1/2 top-1/2 block bg-primary"
        style={{
          width: size * 0.16,
          height: size * 0.16,
          marginLeft: size * -0.08,
          marginTop: size * -0.08,
          animation: 'pulse-square 1.2s steps(2) infinite',
        }}
      />
    </div>
  );
}

/** An indeterminate bar that never pretends to know a percentage. */
export function IndeterminateBar({ className }: { className?: string }) {
  return (
    <div
      className={cn('h-1 w-full overflow-hidden rounded-full bg-border', className)}
      role="progressbar"
      aria-label="Working"
    >
      <div
        className="h-full w-1/4 rounded-full bg-gradient-to-r from-primary to-primary-bright"
        style={{ animation: 'bar-scan 1.4s cubic-bezier(0.2, 0, 0, 1) infinite' }}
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
      className={cn('font-mono text-[0.75rem] leading-relaxed text-muted-foreground', className)}
      style={{ animation: 'rise-in var(--dur-base) var(--ease-mech) both' }}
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
      <Reticle />
      <p className="display-lower mt-7 text-[1.5rem]">{title}</p>
      <div className="mt-2 min-h-[3rem] max-w-[30rem]">
        <LoadingSteps steps={steps} interval={interval} />
      </div>
      <IndeterminateBar className="mt-4 max-w-[16rem]" />
    </div>
  );
}

/** Content-shaped skeleton. Matches the layout it replaces, so nothing jumps. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('shimmer rounded-lg', className)} />;
}
