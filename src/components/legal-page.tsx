import * as React from 'react';

/**
 * Shared shell for the legal pages.
 *
 * The banner is not decoration. PART 9 of the build plan assigns the Terms,
 * the Privacy Policy and the anti-charity model to an external lawyer, and
 * these drafts exist so the product is not shipping with dead links - not as a
 * substitute for that review.
 */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[42rem] px-6 py-14 sm:py-20">
      <h1 className="display text-[2rem] leading-tight">{title}</h1>
      <p className="mt-2 text-[0.8125rem] text-muted-foreground">Last updated {updated}</p>

      <div className="mt-8 rounded-lg border border-border bg-muted/50 px-4 py-3.5">
        <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Draft pending legal review.</span> This
          document describes how the product actually behaves today, written by the team that built
          it. It has not been reviewed by a lawyer and must be before Brutal Mode, deposits or any
          money movement goes live.
        </p>
      </div>

      <div className="legal mt-10 space-y-8">{children}</div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[1.0625rem] font-medium">{title}</h2>
      <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export function List({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="ml-4 list-disc space-y-1.5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}
