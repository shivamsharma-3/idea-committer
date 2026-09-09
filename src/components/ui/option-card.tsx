'use client';

import { cn } from '@/lib/utils';

/**
 * A radio option with room for a sentence of explanation.
 *
 * Lifted out of the setup wizard when the pace screen needed the same control.
 * It is a `button` rather than a real radio because the whole card is the hit
 * target and the description sits inside it; `aria-pressed` carries the state
 * that a radio's `checked` would.
 */
export function OptionCard({
  selected,
  onClick,
  title,
  body,
  badge,
  disabled,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  body?: string;
  badge?: string;
  disabled?: boolean;
}) {
  const hasBody = Boolean(body && body.trim().length > 0);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'group rounded-xl border p-3.5 sm:p-4 text-left transition-all duration-150 cursor-pointer shadow-2xs',
        selected
          ? 'border-primary bg-primary/[0.045] ring-1 ring-primary/30 shadow-xs'
          : 'border-border/80 bg-card hover:border-border hover:bg-muted/40 hover:shadow-xs',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <span className="flex items-center gap-2.5">
        <span
          className={cn(
            'flex size-4 shrink-0 items-center justify-center rounded-full border-2 transition-all',
            selected
              ? 'border-primary bg-background'
              : 'border-border/80 bg-background group-hover:border-foreground/50',
          )}
        >
          {selected && <span className="size-1.5 rounded-full bg-primary" />}
        </span>
        <span
          className={cn(
            'text-[0.9375rem] transition-colors',
            selected ? 'font-semibold text-foreground' : 'font-medium text-foreground/90',
          )}
        >
          {title}
        </span>
        {badge && (
          <span className="rounded-full bg-muted/80 px-2 py-0.5 text-[0.6875rem] font-mono text-muted-foreground">
            {badge}
          </span>
        )}
      </span>
      {hasBody && (
        <span className="mt-1.5 block pl-6 text-[0.875rem] leading-relaxed text-muted-foreground">
          {body}
        </span>
      )}
    </button>
  );
}
