'use client';

import { useEffect, useId, useRef, useState } from 'react';
import styles from './wordmark.module.css';

import { Outlines, flourish } from './outlines';

// The masks follow the pen, while the original outlines set the thickness and taper.
const strokes = [
  {
    name: 'oval',
    width: 29,
    d: 'M72 7C43 1 16 32 12 69C8 98 26 115 48 113C76 112 96 82 98 49C100 22 88 6 65 6',
  },
  { name: 'first', width: 24, d: 'M180 21Q146 -17 133 46L122 108Q117 135 89 144' },
  { name: 'second', width: 24, d: 'M221 20Q185 -19 173 48L162 107Q158 135 130 144' },
  { name: 'link', width: 20, d: 'M29 90L37 78C79.5 12 191.5 93.5 269 26L276 20' },
] as const;

export function Wordmark({ defer = false }: { defer?: boolean }) {
  const id = useId();
  const ref = useRef<SVGSVGElement>(null);
  const [phase, setPhase] = useState<'intro' | 'idle' | 'replay'>(defer ? 'idle' : 'intro');
  const url = (name: string) => `url(#${id}-${name})`;

  useEffect(() => {
    const logo = ref.current;
    if (!logo || !defer || !('IntersectionObserver' in window)) return;
    let introduced = false;
    const observer = new IntersectionObserver(([entry]) => {
      // A short loading skeleton can temporarily put the footer in the viewport.
      const visible =
        entry.isIntersecting && !document.querySelector('#content > [aria-busy="true"]');
      logo.toggleAttribute('data-offscreen', !visible);
      if (!visible || introduced) return;
      introduced = true;
      setPhase('intro');
    });
    observer.observe(logo);
    return () => observer.disconnect();
  }, [defer]);

  function replay() {
    const logo = ref.current;
    if (
      !logo ||
      !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches
    ) {
      return;
    }
    // A pointer can interrupt the idle highlight, but never the pen strokes.
    if (phase !== 'idle' && logo.getAnimations({ subtree: true }).length) return;
    setPhase('replay');
  }

  return (
    <svg
      ref={ref}
      data-phase={phase}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') replay();
      }}
      role="img"
      aria-label="Off Paper"
      viewBox="-4 -8 582 159"
      fill="currentColor"
      fillRule="evenodd"
      className={`${styles.logo} h-auto w-[9rem] min-[380px]:w-[10rem] lg:w-[11.5rem] text-[#996021] dark:text-[#edc584]`}
    >
      <defs>
        {strokes.map(({ name, d, width }) => (
          <mask
            key={name}
            id={`${id}-${name}`}
            maskUnits="userSpaceOnUse"
            x="-4"
            y="-8"
            width="305"
            height="159"
          >
            <path
              className={styles[name]}
              d={d}
              pathLength="1"
              stroke="white"
              strokeWidth={width}
              fill="none"
            />
          </mask>
        ))}
        <clipPath id={`${id}-edge`}>
          <path d={flourish} />
        </clipPath>
        <linearGradient id={`${id}-light`}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".55" stopColor="white" stopOpacity=".8" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-sheen`}>
          <stop stopColor="#b66822" stopOpacity="0" />
          <stop offset=".22" stopColor="#b66822" stopOpacity=".32" />
          <stop offset=".43" stopColor="#ffdfa2" stopOpacity=".4" />
          <stop offset=".62" stopColor="#fff9e6" stopOpacity=".9" />
          <stop offset=".73" stopColor="#ffeabe" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffeabe" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Outlines mask={url} paperClass={`${styles.paper} fill-[#101d25] dark:fill-[#f6f1e6]`} />
      <g mask={url('link')}>
        <path d={flourish} />
        <g clipPath={url('edge')}>
          <rect
            key={phase}
            className={styles.glint}
            fill={url(phase === 'idle' ? 'sheen' : 'light')}
            width={phase === 'idle' ? 124 : 80}
            height="90"
            onAnimationEnd={() => setPhase('idle')}
          />
        </g>
      </g>
    </svg>
  );
}
