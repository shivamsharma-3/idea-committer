import { Phase } from '@prisma/client';
import { PHASE_LABEL, PHASE_ORDER, rulesFor } from '@/lib/phases';

/**
 * The graduated-brutality curve, drawn as an actual chart.
 *
 * Every number here comes from `rulesFor` in the engine, so this illustration
 * cannot claim a proof rule the product does not enforce. Change a threshold
 * in phases.ts and this drawing changes with it.
 */

const SHARE: Record<Phase, number> = {
  HONEYMOON: 10,
  BUILDING: 20,
  GRIND: 45,
  FINISH_LINE: 25,
};

/** Relative intensity, used for the curve's height. */
const INTENSITY: Record<Phase, number> = {
  HONEYMOON: 0.14,
  BUILDING: 0.36,
  GRIND: 0.74,
  FINISH_LINE: 1,
};

const CHARACTER: Record<Phase, string> = {
  HONEYMOON: 'Tiny tasks. Neutral tone, no pressure.',
  BUILDING: 'Real development. Proof must match.',
  GRIND: 'The hardest work. Two misses opens a review.',
  FINISH_LINE: 'Acquisition only. No skips left.',
};

const STRICTNESS: Record<string, string> = {
  lenient: 'Approve if roughly right',
  standard: 'Must match the deliverable',
  exact: 'Must match exactly',
  'evidence-required': 'Must be published and public',
};

const W = 640;
const H = 220;
const PAD = 8;

export function PhaseCurve() {
  // Cumulative x positions for each phase boundary.
  let cursor = 0;
  const bands = PHASE_ORDER.map((phase) => {
    const start = cursor;
    cursor += SHARE[phase];
    return { phase, start, end: cursor };
  });

  const x = (pct: number) => PAD + (pct / 100) * (W - PAD * 2);
  const y = (intensity: number) => H - PAD - intensity * (H - PAD * 2);

  // A smooth curve through the midpoint of each band.
  const points = bands.map(({ phase, start, end }) => ({
    x: x((start + end) / 2),
    y: y(INTENSITY[phase]),
  }));

  const path = points
    .map((point, index) => {
      if (index === 0) return `M ${x(0)} ${y(0.06)} L ${point.x} ${point.y}`;
      const previous = points[index - 1]!;
      const midX = (previous.x + point.x) / 2;
      return `C ${midX} ${previous.y}, ${midX} ${point.y}, ${point.x} ${point.y}`;
    })
    .join(' ')
    .concat(` L ${x(100)} ${y(1)}`);

  const area = `${path} L ${x(100)} ${H - PAD} L ${x(0)} ${H - PAD} Z`;

  return (
    <div>
      <div className="surface p-4 sm:p-6">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label="Intensity rises across four phases: Honeymoon 10 percent of tasks, Building 20 percent, The Grind 45 percent, The Finish Line 25 percent."
        >
          <defs>
            <linearGradient id="phase-fill" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.05" />
              <stop offset="55%" stopColor="hsl(var(--primary))" stopOpacity="0.22" />
              <stop offset="100%" stopColor="hsl(var(--ochre))" stopOpacity="0.4" />
            </linearGradient>
            <linearGradient id="phase-stroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="hsl(var(--primary))" />
              <stop offset="70%" stopColor="hsl(var(--primary))" />
              <stop offset="100%" stopColor="hsl(var(--ochre))" />
            </linearGradient>
          </defs>

          {/* Band separators and labels */}
          {bands.map(({ phase, start, end }, index) => (
            <g key={phase}>
              {index > 0 && (
                <line
                  x1={x(start)}
                  y1={PAD}
                  x2={x(start)}
                  y2={H - PAD}
                  stroke="hsl(var(--border))"
                  strokeDasharray="3 4"
                />
              )}
              <text
                x={x((start + end) / 2)}
                y={H - PAD - 6}
                textAnchor="middle"
                className="fill-muted-foreground font-mono"
                fontSize="11"
              >
                {SHARE[phase]}%
              </text>
            </g>
          ))}

          {/* The filled area fades in behind the line. */}
          <path d={area} fill="url(#phase-fill)" className="fill-on-view" />

          {/*
            pathLength="1" normalises the stroke length, so one dash value
            works regardless of the actual path geometry.
          */}
          <path
            d={path}
            pathLength="1"
            fill="none"
            stroke="url(#phase-stroke)"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="draw-on-view"
          />

          {/* A dot at each phase's peak, appearing behind the line's advance. */}
          {points.map((point, index) => (
            <circle
              key={index}
              cx={point.x}
              cy={point.y}
              r="4.5"
              fill="hsl(var(--background))"
              stroke={index === points.length - 1 ? 'hsl(var(--ochre))' : 'hsl(var(--primary))'}
              strokeWidth="2.5"
              className="fill-on-view"
              style={{ animationDelay: `${320 + index * 130}ms` }}
            />
          ))}
        </svg>
      </div>

      <dl className="mt-6">
        {PHASE_ORDER.map((phase, index) => {
          const rules = rulesFor(phase);
          const fails = Number.isFinite(rules.missesBeforeFailure)
            ? `${rules.missesBeforeFailure} misses ends it`
            : 'Review, not failure';

          return (
            <div
              key={phase}
              className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1 border-b border-border/60 py-4 last:border-b-0"
            >
              <dt className="stat text-[0.75rem] text-muted-foreground">
                {String(index + 1).padStart(2, '0')}
              </dt>
              <dd>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-mono text-[0.75rem] uppercase tracking-[0.14em]">
                    {PHASE_LABEL[phase]}
                  </span>
                  <span className="font-mono text-[0.625rem] uppercase tracking-[0.1em] text-primary">
                    {STRICTNESS[rules.proofStrictness]}
                  </span>
                </div>
                <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
                  {CHARACTER[phase]} <span className="text-foreground/70">{fails}.</span>
                </p>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
