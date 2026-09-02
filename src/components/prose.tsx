import { toBlocks } from '@/lib/prose';
import { cn } from '@/lib/utils';

/**
 * Renders a model-written description as paragraphs and numbered steps.
 *
 * Deliberately not a markdown renderer. The only structure worth recovering
 * here is "these are sequential steps", and a full markdown pipeline would
 * also happily render headings, tables and images that a task description has
 * no business containing.
 */
export function Prose({ text, className }: { text: string; className?: string }) {
  const blocks = toBlocks(text);

  return (
    <div className={cn('space-y-4 text-[0.9375rem] leading-relaxed', className)}>
      {blocks.map((block, index) =>
        block.kind === 'steps' ? (
          <ol key={index} className="space-y-2.5">
            {block.items.map((item, step) => (
              <li key={step} className="flex gap-3">
                <span className="stat shrink-0 pt-[0.15em] text-[0.75rem] text-muted-foreground">
                  {String(step + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </div>
  );
}
