import { toBlocks } from '@/lib/prose';
import { cn } from '@/lib/utils';

/**
 * Renders a model-written description as paragraphs and clean numbered steps.
 * Clean editorial typography without box cards or unnecessary borders.
 */
export function Prose({ text, className }: { text: string; className?: string }) {
  const blocks = toBlocks(text);

  return (
    <div className={cn('space-y-4 text-[0.9375rem] leading-relaxed', className)}>
      {blocks.map((block, index) =>
        block.kind === 'steps' ? (
          <ol key={index} className="my-3 space-y-3">
            {block.items.map((item, step) => (
              <li key={step} className="flex items-baseline gap-3 text-foreground">
                <span className="stat shrink-0 font-mono text-xs font-semibold text-primary pt-0.5">
                  {String(step + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1 leading-relaxed text-foreground/90">
                  {item}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p key={index} className="text-muted-foreground leading-relaxed">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}
