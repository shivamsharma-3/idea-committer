'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Pointer-tracked 3D tilt.
 *
 * Two rules keep this on the right side of tasteful:
 *
 *  1. The maximum rotation is small (6 degrees by default). Anything larger
 *     stops reading as a physical object catching the light and starts
 *     reading as a novelty.
 *  2. Values are written to CSS custom properties and applied by a class, not
 *     set through React state. State would re-render the subtree on every
 *     pointermove; this touches only the style attribute and stays on the
 *     compositor.
 *
 * Disabled outright under prefers-reduced-motion and on coarse pointers, where
 * there is no hover to track and the transform only costs battery.
 */
export function Tilt({
  children,
  className,
  max = 6,
  disabled,
}: {
  children: React.ReactNode;
  className?: string;
  max?: number;
  disabled?: boolean;
}) {
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const frame = React.useRef(0);

  const enabled = React.useMemo(() => {
    if (disabled) return false;
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }, [disabled]);

  const handleMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!enabled || event.pointerType === 'touch') return;
      const root = rootRef.current;
      if (!root) return;

      const rect = root.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;

      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        root.dataset.active = 'true';
        // Inverted on X so the card leans toward the cursor, not away.
        root.style.setProperty('--tilt-x', `${(0.5 - py) * max * 2}deg`);
        root.style.setProperty('--tilt-y', `${(px - 0.5) * max * 2}deg`);
        root.style.setProperty('--pointer-x', `${px * 100}%`);
        root.style.setProperty('--pointer-y', `${py * 100}%`);
      });
    },
    [enabled, max],
  );

  const handleLeave = React.useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    cancelAnimationFrame(frame.current);
    // Dropping data-active restores the slow easing, so it settles back
    // rather than snapping.
    root.dataset.active = 'false';
    root.style.setProperty('--tilt-x', '0deg');
    root.style.setProperty('--tilt-y', '0deg');
  }, []);

  React.useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return (
    <div
      ref={rootRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onPointerCancel={handleLeave}
      className={cn('tilt-root', className)}
    >
      <div className="tilt-body h-full">{children}</div>
    </div>
  );
}
