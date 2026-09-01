import * as React from 'react';
import { InView } from '@/components/in-view';
import { Parallax } from '@/components/parallax';
import { cn } from '@/lib/utils';

/**
 * One shell for every landing-page section.
 *
 * The page used to build each section by hand, so padding, column splits and
 * heading treatment drifted between them - which read as "ups and downs"
 * rather than as one designed page.
 *
 * The structure is now fixed, and the important property is that every row
 * spans the full measure. The first version put the heading in a single
 * narrow column and left the right half of the page empty, which is the thing
 * that made it look unfinished. So:
 *
 *     ─── eyebrow ───────────────────────────────── rule to the right edge ───
 *
 *     Heading, six columns              Lede, five columns, offset right
 *
 *     Body: full width, or a 6 / 5 split against an aside
 *
 * A twelve-column grid with a real gutter between 6 and 8 - the empty seventh
 * column is the gutter, and it is what keeps the two blocks from reading as
 * one run of text.
 */
export function Section({
  eyebrow,
  heading,
  lede,
  children,
  aside,
  wide,
  className,
}: {
  eyebrow: string;
  heading: React.ReactNode;
  /**
   * Sits opposite the heading. Worth supplying on every section: without it
   * the top row is half empty, which is the exact problem this shell exists
   * to solve.
   */
  lede?: string;
  children?: React.ReactNode;
  /** Right-hand column, five wide. Diagrams, charts, product shots. */
  aside?: React.ReactNode;
  /** Children run the full measure beneath the heading row. */
  wide?: boolean;
  className?: string;
}) {
  return (
    <InView
      as="section"
      className={cn('mx-auto w-full max-w-measure px-6 py-20 sm:py-24', className)}
    >
      {/* The rule runs to the right edge, so the header occupies the full
          measure even when the label is three words long. */}
      <div className="rise flex items-center gap-5">
        <p className="eyebrow shrink-0">{eyebrow}</p>
        <span className="rule-draw h-px flex-1 bg-border" aria-hidden />
      </div>

      <div className="mt-9 grid gap-x-12 gap-y-6 lg:grid-cols-12">
        <h2 className="hinge-in display-lower text-balance text-[clamp(1.75rem,3.6vw,2.5rem)] lg:col-span-6">
          {heading}
        </h2>

        {lede && (
          <p className="rise rise-3 self-end text-[1rem] leading-relaxed text-muted-foreground lg:col-span-5 lg:col-start-8">
            {lede}
          </p>
        )}
      </div>

      {aside ? (
        <div className="mt-12 grid gap-x-12 gap-y-10 lg:grid-cols-12">
          {/* Text takes the wider half. The aside is a supporting exhibit and
              should not out-weigh the argument it illustrates. */}
          {children && <div className="lg:col-span-6">{children}</div>}
          {/* Without a left column there is nothing to sit beside, so the
              aside takes the whole measure rather than stranding six empty
              columns next to it. */}
          {/* Only the exhibit drifts. Parallax on a column of running text
              makes it drift out of line with the paragraph it answers. */}
          <div className={cn(children ? 'lg:col-span-5 lg:col-start-8' : 'lg:col-span-12')}>
            <Parallax speed={46}>{aside}</Parallax>
          </div>
        </div>
      ) : (
        children && <div className={cn('mt-12', !wide && 'lg:mt-10')}>{children}</div>
      )}
    </InView>
  );
}
