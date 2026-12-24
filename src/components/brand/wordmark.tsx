'use client';

import { useEffect, useId, useRef, useState } from 'react';
import styles from './wordmark.module.css';

const flourish = 'M37 78C73 5 181 88 269 26C202 99 86 19 37 78Z';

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
      <path
        mask={url('oval')}
        d="M67 4C97 4 111 24 109 52C107 87 79 116 47 116C17 116 -1 94 1 66C3 34 31 4 67 4ZM67 9C42 9 24 40 23 74C22 96 32 110 47 110C72 110 86 80 87 49C88 25 84 9 67 9Z"
      />
      <path
        mask={url('first')}
        d="M95 141C103 138 107 129 111 111L124 46C129 16 149 -5 176 6L168 21C155 -1 148 12 142 48L132 105Q127 139 95 143Z"
      />
      <path
        mask={url('second')}
        d="M136 141C144 138 149 129 153 111L164 48C171 10 188 -5 215 4L208 19C195 0 189 14 182 48L172 105Q167 139 136 143Z"
      />
      <g className={`${styles.paper} fill-[#101d25] dark:fill-[#f6f1e6]`}>
        <path d="M219 6H263C323 6 318 72 256 72H242L238 94Q235 110 248 112V114H201V112Q214 109 217 94L229 26Q232 11 219 8ZM253 11L243 67H254C288 67 292 11 263 11Z" />
        <path
          transform="translate(309 114)"
          d="M2 -55C17 -80 62 -81 62 -50V-15Q62 -6 69 -8C65 3 48 7 44 -7C28 8 1 4 1 -14C1 -31 21 -32 44 -40V-48C44 -68 28 -71 4 -52ZM44 -35C33 -30 20 -28 20 -16C20 -5 35 -4 44 -13Z"
        />
        <path
          transform="translate(379 114)"
          d="M0 -66L23 -74V-62C37 -84 74 -74 74 -40C74 -14 54 7 23 0V17Q23 26 30 31H0Q5 25 5 17V-50Q5 -60 0 -64ZM23 -55V-15C23 -1 54 4 54 -36Q54 -81 23 -55Z"
        />
        <path
          transform="translate(458 114)"
          d="M62 -40H19C18 -10 41 -2 61 -22L63 -21C48 15 0 6 0 -35C0 -79 63 -92 62 -40ZM19 -45H44Q44 -69 33 -69Q20 -69 19 -45Z"
        />
        <path
          transform="translate(524 114)"
          d="M0 -66L23 -74V-54Q31 -75 49 -74L46 -54Q32 -61 23 -46V-17Q23 -5 30 0H0Q5 -5 5 -17V-50Q5 -60 0 -64Z"
        />
      </g>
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
