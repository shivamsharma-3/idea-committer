'use client';

import * as React from 'react';

/**
 * One figure in the landing page's number strip.
 *
 * Counts up from zero on first view. The count is cosmetic, so it is skipped
 * entirely under reduced motion and for values small enough that animating
 * them would be silly - watching a number crawl from 0 to 3 reads as padding.
 */
const ANIMATE_ABOVE = 8;
const DURATION = 900;

export function LiveCount({
  label,
  value,
  note,
}: {
  label: string;
  value: number;
  note?: string;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = React.useState(value);
  const started = React.useRef(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const still =
      value <= ANIMATE_ABOVE ||
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (still) {
      setShown(value);
      return;
    }

    setShown(0);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || started.current) return;
        started.current = true;
        observer.disconnect();

        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / DURATION);
          // Ease out cubic, so it decelerates into the final figure.
          const eased = 1 - Math.pow(1 - t, 3);
          setShown(Math.round(value * eased));
          if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      },
      { threshold: 0.4 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);

  return (
    <div ref={ref} className="border-b border-r px-4 py-6 sm:px-6 sm:py-8">
      <p className="stat text-[clamp(1.75rem,5vw,2.75rem)] leading-none">
        {shown.toLocaleString()}
      </p>
      <p className="eyebrow mt-3">{label}</p>
      {note && (
        <p className="mt-1 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground/70">
          {note}
        </p>
      )}
    </div>
  );
}
