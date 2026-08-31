'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Reveals its children once, when they first scroll into view.
 *
 * Deliberately one-way: elements that re-animate every time you scroll past
 * them are the fastest way to make a site feel like a demo. Once revealed,
 * this stops observing and never touches the element again.
 *
 * Uses IntersectionObserver rather than a scroll listener so it costs nothing
 * on the main thread, and starts visible when the API is unavailable or the
 * visitor asked for reduced motion - the content is the point, the animation
 * is not.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  /** Milliseconds. Use small increments to stagger siblings. */
  delay?: number;
  as?: 'div' | 'section' | 'li' | 'article';
}) {
  const ref = React.useRef<HTMLElement | null>(null);
  const [shown, setShown] = React.useState(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      // Fires slightly before the element reaches the fold, so it has already
      // finished animating by the time it is properly in view.
      { rootMargin: '0px 0px -12% 0px', threshold: 0.05 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={cn(className)}
      style={{
        opacity: shown ? 1 : 0,
        transform: shown ? 'translate3d(0,0,0)' : 'translate3d(0, 18px, 0)',
        transition: `opacity var(--dur-slow) var(--ease-out-expo) ${delay}ms, transform var(--dur-slow) var(--ease-out-expo) ${delay}ms`,
      }}
    >
      {children}
    </Tag>
  );
}
