'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Adds `.in-view` to its wrapper the first time it scrolls into view.
 *
 * The one honest way to trigger an entrance: not on mount (which fires while
 * the element is still four screens down) and not on the view timeline (which
 * runs to completion whenever the document timeline is paused, as it is in a
 * background tab).
 *
 * The contract for anything styled off this class is that the BASE state must
 * be the finished state, and `.in-view` starts an animation toward it. If the
 * observer never fires, the content is simply there.
 *
 * Fires once and disconnects: re-animating on every pass up and down the page
 * is a distraction, not a delight.
 */
export function InView({
  children,
  className,
  /** How much of the element must be showing before it triggers. */
  amount = 0.25,
  /** Delay before the class lands, for staggering siblings. */
  delay = 0,
  as: Tag = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  amount?: number;
  delay?: number;
  as?: 'div' | 'section' | 'figure' | 'li';
}) {
  const ref = React.useRef<HTMLElement | null>(null);
  const [seen, setSeen] = React.useState(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;

    // If it is already on screen at mount — a deep link, a reload partway
    // down the page — trigger straight away rather than waiting for a scroll
    // that may never come.
    let timer: ReturnType<typeof setTimeout> | undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        timer = setTimeout(() => setSeen(true), delay);
      },
      { threshold: amount, rootMargin: '0px 0px -8% 0px' },
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [amount, delay, seen]);

  return (
    <Tag ref={ref as never} className={cn(className, seen && 'in-view')}>
      {children}
    </Tag>
  );
}
