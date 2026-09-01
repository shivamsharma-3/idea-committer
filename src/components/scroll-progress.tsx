'use client';

import * as React from 'react';

/**
 * A hairline at the foot of the sticky header showing how far down the page
 * you are.
 *
 * Written straight to a style property from a rAF-throttled scroll handler.
 * Putting the value in React state would re-render the header on every frame
 * of every scroll, for a two-pixel line.
 *
 * Hidden when the page is too short to scroll meaningfully - a progress bar
 * that is always full is just a border.
 */
export function ScrollProgress() {
  const ref = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const bar = ref.current;
    if (!bar) return;

    let frame = 0;

    const update = () => {
      frame = 0;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable < 400) {
        bar.style.opacity = '0';
        return;
      }
      bar.style.opacity = '1';
      const progress = Math.min(1, Math.max(0, window.scrollY / scrollable));
      bar.style.transform = `scaleX(${progress})`;
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      className="absolute inset-x-0 bottom-[-1px] h-px origin-left bg-primary transition-opacity duration-300"
      style={{ transform: 'scaleX(0)' }}
    />
  );
}
