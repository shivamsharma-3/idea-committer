import * as React from 'react';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'accent' | 'outline';

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        tone === 'neutral' && 'bg-muted text-muted-foreground',
        tone === 'accent' && 'bg-primary/10 text-primary dark:bg-primary/20',
        tone === 'outline' && 'border border-border text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}
