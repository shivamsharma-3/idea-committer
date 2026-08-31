'use client';

import * as React from 'react';
import { reportError } from '@/lib/observability';

/**
 * Last resort: the root layout itself failed, so this renders its own html
 * shell with inline styles rather than depending on anything that just broke.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    reportError(error, { scope: 'ui/global', tags: { digest: error.digest ?? 'none' } });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: '2rem',
          background: '#faf8f5',
          color: '#1f1d1a',
          fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
        }}
      >
        <div style={{ maxWidth: '32rem' }}>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 500, margin: 0 }}>
            The page could not load.
          </h1>
          <p style={{ marginTop: '0.75rem', lineHeight: 1.65, color: '#5c574f' }}>
            Your sprint and everything you have written are unaffected. Reloading usually clears
            this.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: '1.5rem',
              height: '2.25rem',
              padding: '0 1rem',
              borderRadius: '0.375rem',
              border: 'none',
              background: '#3b5f55',
              color: '#faf8f5',
              fontSize: '0.875rem',
              cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
