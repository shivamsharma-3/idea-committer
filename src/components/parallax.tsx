'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Moves its child against the scroll as it crosses the viewport.
 *
 * `speed` is how far it drifts, in pixels, across the whole crossing: positive
 * lags behind the page, negative runs ahead of it. Kept small by default -
 * past about 60px the element visibly detaches from the text it belongs to,
 * which reads as a bug rather than as depth.
 *
 * Writes straight to the style attribute from a rAF-throttled scroll handler.
 * React state here would re-render the subtree on every frame of every scroll.
 * Transform only, so a browser that never runs this leaves the element exactly
 * where the grid put it.
 */
export function Parallax({
  children,
  className,
  speed = 40,
}: {
  children: React.ReactNode;
  className?: string;
  speed?: number;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(min-width: 1024px)').matches) return;

    let frame = 0;
    let onScreen = true;

    const update = () => {
      frame = 0;
      if (!onScreen) return;

      const rect = node.getBoundingClientRect();
      if (!rect.height) return;

      // 0 as the element's top enters from below, 1 as its bottom leaves past
      // the top, and CLAMPED to that range. Unclamped, an element still four
      // screens down reports a progress of -3 and gets thrown 200px out of
      // position - the offset has to stay inside +/- speed/2 at all times.
      const raw = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
      const progress = Math.min(1, Math.max(0, raw));

      // Centred on zero, so mid-screen is exactly where the grid put it.
      node.style.transform = `translate3d(0, ${((0.5 - progress) * speed).toFixed(2)}px, 0)`;
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(update);
    };

    const visibility = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry?.isIntersecting ?? true;
        if (onScreen) onScroll();
      },
      { rootMargin: '20% 0px' },
    );
    visibility.observe(node);

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      visibility.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [speed]);

  return (
    <div ref={ref} className={cn('will-change-transform', className)}>
      {children}
    </div>
  );
}
