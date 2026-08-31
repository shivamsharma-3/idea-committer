import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-[34rem] px-6 py-24 sm:py-32">
      <h1 className="display text-[1.75rem]">Nothing here</h1>
      <p className="mt-3 text-[0.9375rem] text-muted-foreground">
        This page does not exist, or it was private and is not any more.
      </p>
      <Link
        href="/"
        className="mt-6 inline-block text-[0.875rem] underline decoration-border underline-offset-4"
      >
        Back to the start
      </Link>
    </div>
  );
}
