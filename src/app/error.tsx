'use client';

import * as React from 'react';
import Link from 'next/link';
import { reportError } from '@/lib/observability';

/**
 * Route-level error boundary.
 *
 * Same language rules as everywhere else: state what happened, offer the next
 * step, do not apologise three times or imply the visitor broke it.
 */
export default function Error({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    reportError(error, { scope: 'ui/route', tags: { digest: error.digest ?? 'none' } });
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-[42rem] px-6 py-24">
      <h1 className="display text-[2rem] leading-tight">This page couldn’t load.</h1>
      <p className="mt-4 max-w-[32rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Check your connection and reload. Your sprint schedule stays the same.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="h-11 rounded-md bg-primary px-4 text-[0.875rem] font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Try again
        </button>
        <Link
          href="/dashboard"
          className="h-11 rounded-md border border-border px-4 text-[0.875rem] font-medium leading-[2.75rem] transition-colors hover:bg-muted"
        >
          Back to my sprint
        </Link>
      </div>

      {error.digest && (
        <p className="mt-8 text-[0.75rem] tabular-nums text-muted-foreground">
          Reference {error.digest}
        </p>
      )}
    </div>
  );
}
