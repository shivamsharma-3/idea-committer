'use client';

import { useEffect, useRef } from 'react';

// A segment of the same minute scale that surrounds the hourglass.
// The entire arc fits inside the right margin, including its end stops.
const radius = 338;
const sweep = 38;
const ticks = Array.from({ length: 61 }, (_, i) => {
  const angle = -sweep + (2 * sweep * i) / 60;
  const major = i % 5 === 0;
  return (
    <path
      key={i}
      transform={`rotate(${angle})`}
      d={`M${-radius} 0h${i % 15 === 0 ? 20 : major ? 13 : 6}`}
      opacity={major ? 0.85 : 0.5}
      strokeWidth={major ? 1.5 : 1}
      vectorEffect="non-scaling-stroke"
    />
  );
});

// On phones the margin can fit a straight ruler with 30 divisions.
const compactTicks = Array.from({ length: 31 }, (_, i) => {
  const y = 16 + i * 14;
  return `M${i % 5 === 0 ? 29 : 70} ${y}H118`;
}).join('');

export function ScrollProgress() {
  const needle = useRef<SVGGElement>(null);
  const compact = useRef<SVGPathElement>(null);
  const trace = useRef<SVGPathElement>(null);

  useEffect(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const range = document.documentElement.scrollHeight - window.innerHeight;
      const fraction = range > 0 ? Math.min(1, Math.max(0, window.scrollY / range)) : 0;
      needle.current?.setAttribute('transform', `rotate(${sweep * (1 - 2 * fraction)})`);
      compact.current?.setAttribute('transform', `translate(0 ${16 + 420 * fraction})`);
      trace.current?.setAttribute('stroke-dashoffset', String(1 - fraction));
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(queue);
    observer.observe(document.body);
    update();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, []);

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="page-dial no-print pointer-events-none fixed z-20 select-none text-primary"
      viewBox="0 0 124 452"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
    >
      <g className="dial-compact">
        <path d={compactTicks} opacity=".68" vectorEffect="non-scaling-stroke" />
        <path
          ref={compact}
          d="M8 0H122"
          transform="translate(0 16)"
          stroke="hsl(var(--ochre))"
          strokeWidth="3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>
      <g className="dial-wide" transform="translate(362 226)">
        <path
          d="M-266.35 -208.09A338 338 0 0 0 -266.35 208.09"
          opacity=".32"
          vectorEffect="non-scaling-stroke"
        />
        {ticks}
        <g stroke="hsl(var(--ochre))">
          <path
            ref={trace}
            d="M-266.35 -208.09A338 338 0 0 0 -266.35 208.09"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset="1"
            strokeWidth="1.4"
            vectorEffect="non-scaling-stroke"
          />
          <g ref={needle} transform="rotate(38)" data-dial-hand="">
            <path d="M-356 0H-308" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <path
              d="M-338 -7l7 7 -7 7 -7 -7Z"
              fill="hsl(var(--ochre))"
              stroke="hsl(var(--background))"
              strokeWidth="2"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}
