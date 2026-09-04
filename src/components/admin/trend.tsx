'use client';

import * as React from 'react';
import type { Series } from '@/lib/admin';
import { formatBucket, RANGE_SHORT, type Range } from '@/lib/range';
import { cn } from '@/lib/utils';

/**
 * A single series over time.
 *
 * One series, so one hue and no legend - the title names it. Four measures on
 * four separate scales are four charts, not one chart with four axes: views
 * run in the hundreds and signups in single digits, and putting those on a
 * shared axis flattens one of them into the baseline while a second y-axis
 * would let the reader draw whatever conclusion they liked from where the
 * lines happen to cross.
 *
 * Area rather than line because a single series reads better filled, and the
 * fill is what makes a flat zero week look like a flat zero week rather than
 * like a missing chart.
 *
 * Nothing here is smoothed. The path is straight segments between real daily
 * counts; a spline would invent values between the points that nobody
 * measured, which on a 30-point series is most of the ink.
 */

type Props = {
  label: string;
  series: Series;
  /** Shown large above the plot. The current headline for this measure. */
  total: number;
  /** Chart ink. Defaults to the brand primary. */
  tone?: 'primary' | 'moss' | 'ochre' | 'clay';
  suffix?: string;
  range: Range;
  grain: 'hour' | 'day';
};

const TONE: Record<NonNullable<Props['tone']>, string> = {
  primary: 'hsl(var(--primary))',
  moss: 'hsl(var(--moss))',
  ochre: 'hsl(var(--ochre))',
  clay: 'hsl(var(--clay))',
};

const W = 320;
const H = 64;
/** Room for the 2px stroke and the hover marker, so neither is clipped. */
const PAD = 5;

export function Trend({ label, series, total, tone = 'primary', suffix, range, grain }: Props) {
  const [hover, setHover] = React.useState<number | null>(null);
  const id = React.useId();
  const ink = TONE[tone];

  const points = series.length;
  const peak = Math.max(1, ...series.map((d) => d.value));

  const x = (i: number) => (points <= 1 ? 0 : (i / (points - 1)) * (W - PAD * 2) + PAD);
  const y = (v: number) => H - PAD - (v / peak) * (H - PAD * 2);

  const line = series.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;

  const active = hover === null ? null : series[hover];

  return (
    <figure className="surface relative overflow-hidden p-4">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </span>
        <span className="stat text-[0.6875rem] tabular-nums text-muted-foreground">
          {RANGE_SHORT[range]}
        </span>
      </figcaption>

      {/*
        The reading, then the shape. A hero number with the trend beneath it is
        the form for "one current value plus how it got there" - a reader who
        only glances gets the number, and the plot is there for the one who
        asks why.
      */}
      <p className="stat mt-2 text-[1.75rem] leading-none tabular-nums">
        {active ? active.value.toLocaleString() : total.toLocaleString()}
        {suffix && <span className="ml-1 text-[0.875rem] text-muted-foreground">{suffix}</span>}
      </p>
      <p className="mt-1 h-4 text-[0.75rem] text-muted-foreground">
        {active
          ? formatBucket(active.bucket, grain)
          : peak === 1 && total === 0
            ? 'nothing yet'
            : `peak ${peak.toLocaleString()}`}
      </p>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 block w-full"
        style={{ height: H }}
        role="img"
        aria-label={`${label}: ${total} across ${points} ${grain === 'hour' ? 'hours' : 'days'}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const ratio = (event.clientX - box.left) / box.width;
          setHover(Math.max(0, Math.min(points - 1, Math.round(ratio * (points - 1)))));
        }}
      >
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ink} stopOpacity="0.28" />
            <stop offset="100%" stopColor={ink} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Recessive baseline. The only grid line a 64px plot has room for. */}
        <line
          x1="0"
          y1={H - PAD}
          x2={W}
          y2={H - PAD}
          stroke="hsl(var(--border))"
          strokeWidth="1"
        />

        <path d={area} fill={`url(#fill-${id})`} />
        <path
          d={line}
          fill="none"
          stroke={ink}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Crosshair. The hit area is the whole plot, so the target is never
            the 2px line itself. */}
        {hover !== null && active && (
          <g>
            <line
              x1={x(hover)}
              y1={PAD}
              x2={x(hover)}
              y2={H - PAD}
              stroke="hsl(var(--border))"
              strokeWidth="1"
            />
            {/* A surface ring so the marker reads against the fill beneath it. */}
            <circle cx={x(hover)} cy={y(active.value)} r="4.5" fill="hsl(var(--card))" />
            <circle cx={x(hover)} cy={y(active.value)} r="3" fill={ink} />
          </g>
        )}
      </svg>
    </figure>
  );
}

/**
 * The same series at a glance, for sitting beside a figure rather than
 * carrying one. No hover: at this size there is nothing to point at.
 */
export function Spark({ series, tone = 'primary', className }: Pick<Props, 'series' | 'tone'> & { className?: string }) {
  const ink = TONE[tone];
  const peak = Math.max(1, ...series.map((d) => d.value));
  const w = 72;
  const h = 20;

  const line = series
    .map((d, i) => {
      const px = series.length <= 1 ? 0 : (i / (series.length - 1)) * w;
      const py = h - 2 - (d.value / peak) * (h - 4);
      return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn('block', className)} aria-hidden>
      <path d={line} fill="none" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
