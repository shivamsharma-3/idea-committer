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
  body: string;
  badge?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'rounded-xl border p-4 text-left transition-colors',
        selected
          ? 'border-primary bg-primary/[0.045]'
          : 'border-border hover:border-input hover:bg-muted/40',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <span className="flex items-center gap-2">
        <span
          className={cn(
            'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
            selected ? 'border-primary' : 'border-input',
          )}
        >
          {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
        </span>
        <span className="text-[0.9375rem] font-medium">{title}</span>
        {badge && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] text-muted-foreground">
            {badge}
          </span>
        )}
      </span>
      <span className="mt-1.5 block pl-6 text-[0.875rem] leading-relaxed text-muted-foreground">
        {body}
      </span>
    </button>
  );
}
