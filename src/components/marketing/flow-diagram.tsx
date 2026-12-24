/**
 * The five-step flow, drawn rather than listed.
 *
 * A numbered <ol> would carry the same words; the point of the drawing is
 * that it shows the loop — step four returns to step three until the proof
 * clears, which is the single most important mechanic in the product and the
 * one a list cannot express.
 */

const STEPS = [
  { n: '01', label: 'Say', detail: 'Choose an idea or describe your own' },
  { n: '02', label: 'Score', detail: 'See what to test on day one' },
  { n: '03', label: 'Plan', detail: 'One deliverable a day, to your deadline' },
  { n: '04', label: 'Prove', detail: 'Checked by a program where it can be' },
  {
    n: '05',
    label: 'Finish',
    detail: 'Share what you built and reach your first users',
  },
];

export function FlowDiagram() {
  return (
    <div className="surface mesh p-6 sm:p-8">
      <div className="relative">
        {/* The connecting spine, behind the nodes. */}
        <span
          aria-hidden
          className="absolute left-4 top-0 hidden h-full w-px bg-gradient-to-b from-primary/40 via-primary/25 to-ochre/40 sm:left-0 sm:top-[1.125rem] sm:h-px sm:w-full sm:bg-gradient-to-r"
        />

        <ol className="relative grid gap-6 sm:grid-cols-5 sm:gap-3">
          {STEPS.map((step, index) => (
            <li key={step.n} className="relative flex gap-4 sm:block">
              <span
                className={[
                  'relative z-10 grid size-9 shrink-0 place-items-center rounded-full font-mono text-[0.6875rem] font-medium',
                  'border bg-background',
                  index === 4 ? 'border-ochre/50 text-ochre' : 'border-primary/40 text-primary',
                ].join(' ')}
              >
                {step.n}
              </span>

              <div className="sm:mt-4">
                <p className="display-lower text-[1rem]">{step.label}</p>
                <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted-foreground">
                  {step.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* The loop: proof failing sends you back, it does not move you on. */}
      <div className="mt-8 flex items-start gap-3 rounded-lg border border-dashed border-clay/40 bg-clay/[0.05] p-4">
        <svg viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden>
          <path
            d="M4 12a8 8 0 0 1 13.7-5.6M20 12a8 8 0 0 1-13.7 5.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M17 3v4h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M7 21v-4h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <p className="text-[0.875rem] leading-relaxed">
          <span className="font-medium">Step four loops.</span>{' '}
          <span className="text-muted-foreground">
            Proof that misses the deliverable comes back with what is wrong. Two resubmissions, then
            the day is missed.
          </span>
        </p>
      </div>
    </div>
  );
}
