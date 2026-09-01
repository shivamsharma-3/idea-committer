/**
 * The mark: a milled seal with a check struck through the centre.
 *
 * A seal is the classic symbol of a binding commitment, which is literally
 * what this product issues — the Sprint Agreement is signed and it cannot be
 * edited afterwards. The milled edge is the coin/seal reference; the check is
 * the other half of the product, which is that nothing counts until it has
 * been verified.
 *
 * Drawn rather than lettered so it stays legible at 24px in the header.
 */

const TICKS = 32;

export function Seal({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  // Milled edge: short radial strokes around the circumference.
  const ticks = Array.from({ length: TICKS }, (_, i) => {
    const angle = (i / TICKS) * Math.PI * 2;
    const inner = 21;
    const outer = 23.5;
    return {
      x1: 24 + Math.cos(angle) * inner,
      y1: 24 + Math.sin(angle) * inner,
      x2: 24 + Math.cos(angle) * outer,
      y2: 24 + Math.sin(angle) * outer,
    };
  });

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
      {/* Milled edge */}
      <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.45">
        {ticks.map((tick, index) => (
          <line key={index} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} />
        ))}
      </g>

      {/* Seal body */}
      <circle cx="24" cy="24" r="19.5" stroke="currentColor" strokeWidth="1.6" opacity="0.9" />
      <circle cx="24" cy="24" r="16" stroke="currentColor" strokeWidth="1" opacity="0.35" />

      {/* The struck check */}
      <path
        d="M16.5 24.4 L21.6 29.4 L31.8 18.8"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
