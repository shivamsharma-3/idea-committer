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

const ACCENT: Record<string, string> = {
  primary: 'text-primary',
  moss: 'text-moss',
  clay: 'text-clay',
  ochre: 'text-ochre',
};

export function LiveCount({
  label,
  value,
  note,
  accent,
}: {
  label: string;
  value: number;
  note?: string;
  accent?: 'primary' | 'moss' | 'clay' | 'ochre';
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = React.useState(value);
  const started = React.useRef(false);

  React.useEffect(() => {
    // Same rule as Reveal: the figure must end up correct on every path, so
    // the snap-to-value timer is armed before anything can return early.
    const failsafe = setTimeout(() => {
      if (started.current) return;
      started.current = true;
      setShown(value);
    }, 1400);

    const node = ref.current;
    if (!node) {
      setShown(value);
      return () => clearTimeout(failsafe);
    }

    const still =
      value <= ANIMATE_ABOVE ||
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (still) {
      setShown(value);
      return () => clearTimeout(failsafe);
    }

    setShown(0);

    // On screen already: start counting now rather than waiting for a scroll.
    const rect = node.getBoundingClientRect();
    const onScreen = rect.top < window.innerHeight && rect.bottom > 0;

    const countUp = () => {
      if (started.current) return;
      started.current = true;
      clearTimeout(failsafe);

      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION);
        const eased = 1 - Math.pow(1 - t, 3);
        setShown(Math.round(value * eased));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    if (onScreen) {
      countUp();
      return () => clearTimeout(failsafe);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        countUp();
      },
      { threshold: 0.4 },
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      clearTimeout(failsafe);
    };
  }, [value]);

  return (
    <div ref={ref} className="bg-background px-5 py-7 sm:px-7 sm:py-9">
      <p
        className={`stat text-[clamp(2rem,5vw,3rem)] leading-none ${accent ? ACCENT[accent] : ''}`}
      >
        {shown.toLocaleString()}
      </p>
      <p className="eyebrow-muted mt-3">{label}</p>
      {note && (
        <p className="mt-1 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground/70">
          {note}
        </p>
      )}
    </div>
  );
}
