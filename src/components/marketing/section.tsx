import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * One shell for every landing-page section.
 *
 * The page previously built each section by hand, so the padding, the column
 * split and the heading treatment drifted between them — which is what read
 * as "ups and downs" rather than as one designed page. Now there is exactly
 * one structure and one vertical rhythm:
 *
 *     eyebrow
 *     heading            aside (optional, right column)
 *     lede
 *     children
 *
 * Two layouts only. With an `aside` it is a two-column split at the same
 * ratio every time; with `wide` the content runs full width beneath the
 * heading. Nothing else.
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
  lede?: string;
  children?: React.ReactNode;
  /** Right-hand column. Diagrams, charts, product shots. */
  aside?: React.ReactNode;
  /** Content runs full width under the heading instead of beside it. */
  wide?: boolean;
  className?: string;
}) {
  const header = (
    <div className={cn(!aside && !wide && 'max-w-[46ch]')}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="display-lower mt-5 text-balance text-[clamp(1.75rem,3.6vw,2.5rem)]">
        {heading}
      </h2>
      {lede && (
        <p className="mt-5 max-w-[52ch] text-[1rem] leading-relaxed text-muted-foreground">
          {lede}
        </p>
      )}
      {children && <div className="mt-7">{children}</div>}
    </div>
  );

  return (
    <section className={cn('reveal mx-auto w-full max-w-measure px-6 py-20 sm:py-24', className)}>
      {aside ? (
        <div className="grid gap-12 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-16">
          {header}
          <div>{aside}</div>
        </div>
      ) : wide ? (
        <>
          <div className="max-w-[46ch]">
            <p className="eyebrow">{eyebrow}</p>
            <h2 className="display-lower mt-5 text-balance text-[clamp(1.75rem,3.6vw,2.5rem)]">
              {heading}
            </h2>
            {lede && (
              <p className="mt-5 max-w-[52ch] text-[1rem] leading-relaxed text-muted-foreground">
                {lede}
              </p>
            )}
          </div>
          {children && <div className="mt-10">{children}</div>}
        </>
      ) : (
        header
      )}
    </section>
  );
}
