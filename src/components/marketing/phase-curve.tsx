import { Phase } from '@prisma/client';
import { PHASE_LABEL, PHASE_ORDER, rulesFor } from '@/lib/phases';

/**
 * The graduated-brutality curve, drawn from the same constants the engine
 * runs on. Importing `rulesFor` rather than restating the numbers means the
 * marketing page cannot claim something the product does not do - change a
 * miss limit in phases.ts and this section changes with it.
 */

const SHARE: Record<Phase, string> = {
  HONEYMOON: '10%',
  BUILDING: '20%',
  GRIND: '45%',
  FINISH_LINE: '25%',
};

const WIDTH: Record<Phase, string> = {
  HONEYMOON: '10%',
  BUILDING: '20%',
  GRIND: '45%',
  FINISH_LINE: '25%',
};

const CHARACTER: Record<Phase, string> = {
  HONEYMOON:
    'Tiny tasks finished inside an hour. Neutral tone, no statistics, no mention of what quitting costs.',
  BUILDING:
    'Real development. Proof must match the deliverable. You may be told, once, how many people stop here.',
  GRIND:
    'The hardest work. Proof is checked exactly. Two missed days opens a review rather than a warning.',
  FINISH_LINE:
    'Acquisition only. Evidence must show the thing happened in public. No skips left, and no undo on a quit.',
};

const STRICTNESS: Record<string, string> = {
  lenient: 'Approve if roughly right',
  standard: 'Must match the deliverable',
  exact: 'Must match exactly',
  'evidence-required': 'Must be published and public',
};

export function PhaseCurve() {
  return (
    <div>
      {/* The proportional bar. Widths are the real phase boundaries. */}
      <div
        className="flex h-12 w-full border"
        role="img"
        aria-label="Sprint phases by share of tasks: Honeymoon 10 percent, Building 20 percent, The Grind 45 percent, The Finish Line 25 percent."
      >
        {PHASE_ORDER.map((phase, index) => (
          <div
            key={phase}
            style={{ width: WIDTH[phase] }}
            className={[
              'relative flex items-center justify-center',
              index > 0 ? 'border-l' : '',
              // Density increases left to right, so the bar itself reads as
              // the escalation it describes.
              index === 0
                ? 'bg-transparent'
                : index === 1
                  ? 'bg-primary/10'
                  : index === 2
                    ? 'bg-primary/25'
                    : 'bg-primary/45',
            ].join(' ')}
          >
            <span className="stat text-[0.6875rem] text-foreground/70">{SHARE[phase]}</span>
          </div>
        ))}
      </div>

      <dl className="mt-8 border-t">
        {PHASE_ORDER.map((phase, index) => {
          const rules = rulesFor(phase);
          const fails = Number.isFinite(rules.missesBeforeFailure)
            ? `${rules.missesBeforeFailure} misses ends it`
            : 'Review, not failure';

          return (
            <div key={phase} className="grid gap-2 border-b py-5 sm:grid-cols-[2rem_minmax(0,1fr)] sm:gap-6">
              <dt className="stat text-[0.75rem] text-muted-foreground">
                {String(index + 1).padStart(2, '0')}
              </dt>
              <dd>
                <p className="font-mono text-[0.75rem] uppercase tracking-[0.14em]">
                  {PHASE_LABEL[phase]}
                </p>
                <p className="mt-2 max-w-[58ch] text-[0.875rem] leading-relaxed text-muted-foreground">
                  {CHARACTER[phase]}
                </p>
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground/80">
                  <span>Proof: {STRICTNESS[rules.proofStrictness]}</span>
                  <span>{fails}</span>
                  <span>
                    Undo:{' '}
                    {rules.undoWindowHours > 0 ? `${rules.undoWindowHours}h` : 'none'}
                  </span>
                </p>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
