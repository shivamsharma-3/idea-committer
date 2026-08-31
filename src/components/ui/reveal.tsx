import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Scroll-in reveal, done entirely in CSS.
 *
 * This was a client component that set opacity from an IntersectionObserver.
 * It broke: on one environment the effect never ran, six of the nine landing
 * page sections stayed at opacity 0, and the page looked empty. Adding a
 * failsafe timer did not fix it, which is the point - every JavaScript
 * failsafe is another thing that can also fail.
 *
 * So there is no JavaScript here at all. `animation-timeline: view()` drives
 * the reveal from scroll position where the browser supports it. Where it
 * does not, the same animation simply runs once on mount. Both paths end with
 * the content visible, and there is no state, no observer and no effect that
 * can leave it hidden.
 *
 * A decorative entrance must never be load-bearing for whether the page can
 * be read.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  /** Milliseconds. Only applies to the non-scroll-timeline fallback. */
  delay?: number;
  as?: 'div' | 'section' | 'li' | 'article';
}) {
  return (
    <Tag
      className={cn('reveal', className)}
      style={delay ? ({ '--reveal-delay': `${delay}ms` } as React.CSSProperties) : undefined}
    >
      {children}
    </Tag>
  );
}
