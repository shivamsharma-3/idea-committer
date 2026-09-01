import { Check, FileImage, Link2, Video } from 'lucide-react';
import { Tilt } from '@/components/ui/tilt';

/**
 * A real generated task.
 *
 * The copy is verbatim output from the live planner for a Notion template
 * pack - nothing here is written for the marketing page.
 *
 * It used to carry fake browser chrome at the top and a caption strip at the
 * bottom. Both are gone: the chrome was pretending this was a screenshot of
 * an account that does not exist, and between them they made the card the
 * heaviest object on the page, out-weighing the argument it was supposed to
 * illustrate. What is left is the task itself, on a card that leans toward
 * the cursor.
 */
export function SampleTask() {
  return (
    <Tilt max={5} className="relative">
      <div className="surface relative overflow-hidden rounded-2xl">
        <span className="tilt-sheen" aria-hidden />

        {/* Progress strip: 14 done, one missed, today, the rest ahead. */}
        <div className="flex gap-[2px] border-b border-border bg-muted/40 px-4 py-2.5">
          {Array.from({ length: 31 }, (_, i) => {
            const state = i === 11 ? 'missed' : i < 14 ? 'done' : i === 14 ? 'today' : 'ahead';
            return (
              <span
                key={i}
                className={[
                  'h-4 flex-1 rounded-[2px]',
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

        <div className="p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-ochre/15 px-2.5 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-ochre">
              The Grind
            </span>
            <span className="stat text-[0.625rem] text-muted-foreground">DAY 15 OF 31</span>
          </div>

          <h3 className="display-lower mt-3 text-[1.125rem] leading-snug">
            Deploy a simple HTML landing page with the purchased domain
          </h3>

          <div className="mt-4 rounded-lg border-l-[3px] border-primary bg-primary/[0.05] p-3.5">
            <p className="eyebrow">What done looks like</p>
            <p className="mt-1.5 text-[0.8125rem] leading-relaxed">
              Live page at the custom domain with hero, headline, CTA, and an email form that
              stores submissions.
            </p>
          </div>

          <dl className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-y border-border/60 py-3">
            <div className="flex items-baseline gap-2">
              <dt className="eyebrow-muted">Tool</dt>
              <dd className="text-[0.8125rem] font-medium">GitHub Pages, free</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="eyebrow-muted">Estimated</dt>
              <dd className="stat text-[0.8125rem]">4 hours</dd>
            </div>
          </dl>

          <div className="mt-4">
            <p className="eyebrow-muted">Proof accepted</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { icon: FileImage, label: 'Screenshot' },
                { icon: Link2, label: 'Live URL' },
                { icon: Video, label: 'Recording' },
              ].map(({ icon: Icon, label }) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-muted-foreground"
                >
                  <Icon className="size-3" />
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2.5 rounded-lg bg-foreground/[0.04] px-3.5 py-2.5">
            <Check className="size-3.5 shrink-0 text-moss" />
            <p className="text-[0.75rem] leading-relaxed text-muted-foreground">
              Day 16 unlocks when this is verified. Not before.
            </p>
          </div>
        </div>
      </div>
    </Tilt>
  );
}
