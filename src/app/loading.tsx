'use client';

import { useEffect, useState } from 'react';
export default function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), 10000);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="mx-auto w-full max-w-[42rem] px-6 py-20" role="status">
      {slow ? (
        <p className="mb-6 text-sm text-muted-foreground">
          Still loading.{' '}
          <button type="button" className="link py-2" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </p>
      ) : (
        <span className="sr-only">Loading</span>
      )}
      <div className="h-8 w-2/3 animate-pulse rounded bg-muted" />
      <div className="mt-5 h-4 w-full animate-pulse rounded bg-muted" />
      <div className="mt-2.5 h-4 w-5/6 animate-pulse rounded bg-muted" />
      <div className="mt-10 h-28 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
