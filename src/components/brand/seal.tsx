/**
 * The mark: an hourglass inside a ruled ring.
 *
 * The product is a fixed window of time with work accumulating inside it, so
 * an hourglass is the literal object rather than a metaphor - the sprint has a
 * hard end date, and the sand does not go back up. The lower chamber is the
 * only filled shape: what has already been done is the part that counts.
 *
 * It replaced a seal struck with a checkmark. A seal says "signed" and a check
 * says "approved", and between them they described a form being processed
 * rather than a deadline being run down.
 *
 * Engraved rather than illustrated: two concentric rules, one weight of line,
 * no fills except the one that carries meaning. Drawn on a 48px grid and
 * checked at 24px, where the header renders it - the neck is deliberately wide
 * enough to stay open at that size instead of closing into a blob.
 */

export function Seal({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Idea Committer"
      fill="none"
    >
      {/* The ring: two rules, the inner lighter, as on an engraved coin. */}
      <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="1.6" opacity="0.9" />
      <circle cx="24" cy="24" r="16.5" stroke="currentColor" strokeWidth="0.9" opacity="0.3" />

      {/* Plates, top and bottom. */}
      <path
        d="M16.5 14 H31.5 M16.5 34 H31.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* The glass: two funnels meeting at a neck that stays open at 24px. */}
      <path
        d="M18.4 14 C18.4 19.2 24 22.5 24 24 C24 25.5 18.4 28.8 18.4 34"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M29.6 14 C29.6 19.2 24 22.5 24 24 C24 25.5 29.6 28.8 29.6 34"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* What has already been done. The only filled shape in the mark. */}
      <path
        d="M20.1 32.6 C21 29.6 23.2 27.3 24 27.3 C24.8 27.3 27 29.6 27.9 32.6 Z"
        fill="currentColor"
      />

      {/* A grain mid-fall, so the glass reads as running rather than stopped. */}
      <circle cx="24" cy="26" r="0.8" fill="currentColor" />
    </svg>
  );
}
