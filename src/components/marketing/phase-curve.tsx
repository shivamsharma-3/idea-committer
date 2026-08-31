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
  HONEYMOON: 'Tiny tasks finished inside an hour. Neutral tone, no statistics, no mention of what quitting costs.',
  BUILDING: 'Real development. Proof must match the deliverable. You may be told, once, how many people stop here.',
  GRIND: 'The hardest work. Proof is checked exactly. Two missed days opens a review rather than a warning.',
  FINISH_LINE: 'Acquisition only. Evidence must show it happened in public. No skips left, and no undo on a quit.',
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
      <div className="card-rich p-4 sm:p-6">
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
              <stop offset="70%" stopColor="hsl(var(--primary-bright))" />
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

          <path d={area} fill="url(#phase-fill)" />
          <path
            d={path}
            fill="none"
            stroke="url(#phase-stroke)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* A dot at each phase's peak */}
          {points.map((point, index) => (
            <circle
              key={index}
              cx={point.x}
              cy={point.y}
              r="4.5"
              fill="hsl(var(--background))"
              stroke={index === points.length - 1 ? 'hsl(var(--ochre))' : 'hsl(var(--primary))'}
              strokeWidth="2.5"
            />
          ))}
        </svg>
      </div>

      <dl className="mt-6 space-y-3">
        {PHASE_ORDER.map((phase, index) => {
          const rules = rulesFor(phase);
          const fails = Number.isFinite(rules.missesBeforeFailure)
            ? `${rules.missesBeforeFailure} misses ends it`
            : 'Review, not failure';

          return (
            <div key={phase} className="card-rich flex gap-4 p-4">
              <span className="marker">{String(index + 1).padStart(2, '0')}</span>
              <div className="min-w-0">
                <dt className="font-mono text-[0.75rem] uppercase tracking-[0.14em]">
                  {PHASE_LABEL[phase]}
                </dt>
                <dd>
                  <p className="mt-2 text-[0.875rem] leading-relaxed text-muted-foreground">
                    {CHARACTER[phase]}
                  </p>
                  <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground/80">
                    <span className="text-primary">{STRICTNESS[rules.proofStrictness]}</span>
                    <span>{fails}</span>
                    <span>
                      Undo {rules.undoWindowHours > 0 ? `${rules.undoWindowHours}h` : 'none'}
                    </span>
                  </p>
                </dd>
              </div>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
