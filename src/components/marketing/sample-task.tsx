import { Check, FileImage, Link2, Video } from 'lucide-react';

/**
 * A real generated task, shown inside device chrome so it reads as the
 * product rather than as a stray block of text.
 *
 * The copy is verbatim output from the live planner for a Notion template
 * pack. It is labelled as an example rather than dressed up as a screenshot
 * of someone's account, because no such account exists yet.
 */
export function SampleTask() {
  return (
    <figure className="device">
      <div className="device-bar">
        <span className="device-dot" />
        <span className="device-dot" />
        <span className="device-dot" />
        <span className="ml-3 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
          Your sprint / Day 15
        </span>
      </div>

      {/* Progress strip: 14 done, one missed, today, the rest ahead. */}
      <div className="flex gap-[3px] border-b border-border bg-muted/40 px-4 py-3">
        {Array.from({ length: 31 }, (_, i) => {
          const state =
            i === 11 ? 'missed' : i < 14 ? 'done' : i === 14 ? 'today' : 'ahead';
          return (
            <span
              key={i}
              className={[
                'h-6 flex-1 rounded-[2px]',
                state === 'done' && 'bg-primary/70',
                state === 'missed' && 'bg-clay/50',
                state === 'today' && 'bg-ochre ring-2 ring-ochre/35',
                state === 'ahead' && 'bg-foreground/[0.07]',
              ]
                .filter(Boolean)
                .join(' ')}
            />
          );
        })}
      </div>

      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-ochre/15 px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-ochre">
            The Grind
          </span>
          <span className="stat text-[0.6875rem] text-muted-foreground">DAY 15 OF 31</span>
        </div>

        <h3 className="display-lower mt-4 text-[1.375rem]">
          Deploy a simple HTML landing page with the purchased domain
        </h3>

        <div className="mt-6 rounded-lg border-l-[3px] border-primary bg-primary/[0.05] p-4">
          <p className="eyebrow">What done looks like</p>
          <p className="mt-2 text-[0.875rem] leading-relaxed">
            Live landing page accessible at the custom domain, displaying the hero section,
            headline, description and CTA button, with the email capture form storing
            submissions.
          </p>
        </div>

        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border bg-muted/40 p-3">
            <dt className="eyebrow-muted">Recommended tool</dt>
            <dd className="mt-1.5 flex items-baseline gap-2">
              <span className="text-[0.9375rem] font-medium">GitHub Pages</span>
              <span className="rounded-full bg-moss/15 px-2 py-0.5 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-moss">
                Free
              </span>
            </dd>
          </div>
          <div className="rounded-lg border bg-muted/40 p-3">
            <dt className="eyebrow-muted">Estimated</dt>
            <dd className="stat mt-1.5 text-[0.9375rem]">4 hours</dd>
          </div>
        </dl>

        <div className="mt-5">
          <p className="eyebrow-muted">Proof accepted</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { icon: FileImage, label: 'Screenshot' },
              { icon: Link2, label: 'Live URL' },
              { icon: Video, label: 'Recording' },
            ].map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground"
              >
                <Icon className="size-3" />
                {label}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3 rounded-lg bg-foreground/[0.04] px-4 py-3">
          <Check className="size-4 shrink-0 text-moss" />
          <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
            Day 16 unlocks when this is verified. Not before.
          </p>
        </div>
      </div>

      <figcaption className="border-t bg-muted/40 px-5 py-3 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground">
        Example — produced by the planner, unedited
      </figcaption>
    </figure>
  );
}
