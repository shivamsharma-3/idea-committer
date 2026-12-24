'use client';

import { useId, useState } from 'react';
import { DURATION_CHOICES, phaseRanges } from '@/lib/phases';
import styles from './commitment-guide.module.css';

const labels = {
  HONEYMOON: 'Start',
  BUILDING: 'Build',
  GRIND: 'Refine',
  FINISH_LINE: 'Find users',
};
const stops = [150, 117, 86, 39];
const trail =
  'M60 150 C82 142 132 155 126 139 S165 131 180 117 C193 105 253 120 244 105 S280 101 300 86 C320 69 376 90 363 72 S406 59 420 39';

export function SprintRoute() {
  const [days, setDays] = useState<(typeof DURATION_CHOICES)[number]>(DURATION_CHOICES[0]);
  const hatch = useId();
  const phases = phaseRanges(days);
  return (
    <figure className={styles.route} data-preset={DURATION_CHOICES.indexOf(days)}>
      <figcaption>Compare sprint lengths</figcaption>
      <div role="group" aria-label="Sample sprint length" className={styles.lengths}>
        {DURATION_CHOICES.map((length) => (
          <button
            type="button"
            key={length}
            aria-pressed={days === length}
            onClick={() => setDays(length)}
          >
            {length} days
          </button>
        ))}
      </div>

      <svg aria-hidden="true" viewBox="0 0 480 198" className={styles.map} fill="none">
        <defs>
          <pattern
            id={hatch}
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <path d="M0 0V4" stroke="currentColor" strokeWidth="1.25" />
          </pattern>
        </defs>
        <g stroke="currentColor" strokeWidth=".8" opacity=".48">
          <path d="M16 63h57m-39-5h55m31-19h54m-25-5h14m115 2h42m-17-5h26" />
          <path
            d="M82 30q5-1 9 4 4-6 10-5m5-9q4 0 7 3 3-4 7-4m-3 24q3 0 6 3 2-4 7-4"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </g>
        <g className={styles.sun}>
          <circle cx="227" cy="61" r="35" stroke="currentColor" opacity=".44" />
          <circle cx="227" cy="61" r="28" fill="currentColor" opacity=".78" />
          <circle
            cx="227"
            cy="61"
            r="44"
            stroke="currentColor"
            strokeWidth="5"
            strokeDasharray=".8 5.48"
            opacity=".58"
          />
        </g>
        <g strokeLinejoin="round">
          <path
            fill="hsl(var(--background))"
            d="M0 125 84 74 110 88 156 54 224 94 264 65 340 109 480 72V182H0Z"
          />
          <path
            fill="currentColor"
            opacity=".14"
            d="M0 125 84 74 110 88 156 54 224 94 264 65 340 109 480 72V182H0Z"
          />
          <path
            stroke="currentColor"
            opacity=".5"
            d="M0 125 84 74 110 88 156 54 224 94 264 65 340 109"
          />
          <path
            fill={`url(#${hatch})`}
            opacity=".55"
            d="M84 74 110 88 86 107 91 94 78 99ZM156 54 224 94 171 111 164 98 147 107 159 84 149 86ZM264 65 336 108 272 118 253 97Z"
          />
          <path
            fill="hsl(var(--background))"
            opacity=".9"
            d="M123 79 156 54 194 77 162 66 164 75 153 67 141 79 143 72ZM241 82 264 65 285 77 267 74 261 79 262 73Z"
          />
          <path
            fill="hsl(var(--background))"
            d="M0 133Q60 87 118 118L202 88 227 99 303 52 333 72 363 65 420 39 480 71V184H0Z"
          />
          <path
            fill="currentColor"
            opacity=".24"
            d="M0 133Q60 87 118 118L202 88 227 99 303 52 333 72 363 65 420 39 480 71V184H0Z"
          />
          <path
            stroke="currentColor"
            opacity=".8"
            d="M0 133Q60 87 118 118L202 88 227 99 303 52 333 72 363 65 420 39 480 71"
          />
          <path
            fill={`url(#${hatch})`}
            opacity=".6"
            d="M303 52 333 72 280 117 299 84 285 90ZM420 39 480 71V156H402L423 109 400 121 426 76 402 90Z"
          />
          <path
            d="M0 143Q57 124 111 133T222 123T311 100T392 88T480 78V184H0Z"
            fill="hsl(var(--background))"
          />
          <path
            d="M0 143Q57 124 111 133T222 123T311 100T392 88T480 78V184H0Z"
            fill="currentColor"
            opacity=".09"
          />
          {Array.from({ length: 8 }, (_, i) => (
            <path
              key={i}
              d={`M0 ${151 + i * 4} Q50 ${119 + i * 8} 117 ${153 + i * 4} T254 ${132 + i * 7} T386 ${117 + i * 8} T480 ${90 + i * 12}`}
              stroke="currentColor"
              opacity=".24"
              strokeWidth=".8"
            />
          ))}
        </g>
        <g fill="currentColor">
          {[
            [8, 165, 1],
            [26, 159, 0.8],
            [41, 164, 0.55],
            [92, 132, 0.5],
            [101, 134, 0.65],
            [194, 150, 0.55],
            [207, 154, 0.8],
            [220, 154, 0.5],
            [338, 133, 0.55],
            [347, 131, 0.8],
            [406, 144, 0.85],
            [423, 143, 1.15],
            [440, 148, 0.87],
            [456, 152, 1.45],
            [471, 153, 0.85],
          ].map(([x, y, scale]) => (
            <path
              key={x}
              transform={`translate(${x} ${y}) scale(${scale})`}
              d="M0-38-5-23-2-25-8-15-4-17-10-6-1-9V0H1V-9L10-6 4-17 8-15 2-25 5-23Z"
            />
          ))}
        </g>
        <g stroke="currentColor" strokeLinecap="round">
          <path d="M420 39V10" strokeWidth="2" />
          <path
            d="M420 10Q427 7 435 11T451 10L446 17 451 23Q444 26 436 23T420 22Z"
            fill="currentColor"
          />
          <path d={trail} stroke="hsl(var(--background))" strokeWidth="6" />
          <path d={trail} strokeWidth="2" strokeDasharray="4 5" />
          <path
            key={days}
            d={trail}
            className={styles.tracing}
            pathLength="1"
            strokeWidth="2.5"
            strokeDasharray="1"
          />
        </g>
        {stops.map((y, i) => (
          <g key={y} transform={`translate(${60 + 120 * i} ${y})`}>
            <path d={`M0 9V${190 - y}`} stroke="currentColor" strokeDasharray="2 4" opacity=".7" />
            <circle r="7" stroke="currentColor" strokeWidth="1.5" fill="hsl(var(--background))" />
            <circle r="3.5" fill="currentColor" />
          </g>
        ))}
      </svg>
      <ol className={styles.phases} aria-live="polite" aria-atomic="true">
        {phases.map(({ phase, start, end }) => (
          <li key={phase}>
            <span>{start === end ? `Day ${start + 1}` : `Days ${start + 1}–${end + 1}`}</span>
            {labels[phase]}
          </li>
        ))}
      </ol>
    </figure>
  );
}
