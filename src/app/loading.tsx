/**
 * Skeleton for server-rendered route transitions. Deliberately plain: three
 * grey bars, no spinner, no pulsing brand mark. Waiting should feel like
 * nothing is happening, because nothing is.
 */
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[42rem] px-6 py-20" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      <div className="h-8 w-2/3 animate-pulse rounded bg-muted" />
      <div className="mt-5 h-4 w-full animate-pulse rounded bg-muted" />
      <div className="mt-2.5 h-4 w-5/6 animate-pulse rounded bg-muted" />
      <div className="mt-10 h-28 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
