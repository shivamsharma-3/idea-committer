import { toBlocks } from '@/lib/prose';
import { cn } from '@/lib/utils';

/**
 * Renders a model-written description as paragraphs and structured numbered steps.
 */
export function Prose({ text, className }: { text: string; className?: string }) {
  const blocks = toBlocks(text);

  return (
    <div className={cn('space-y-3.5 text-[0.9375rem] leading-relaxed', className)}>
      {blocks.map((block, index) =>
        block.kind === 'steps' ? (
          <ol key={index} className="space-y-2.5 my-3">
            {block.items.map((item, step) => (
              <li
                key={step}
                className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5 transition-colors hover:bg-muted/40"
              >
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[0.6875rem] font-semibold text-primary mt-0.5">
                  {step + 1}
                </span>
                <span className="min-w-0 flex-1 text-[0.9375rem] text-foreground/90 leading-relaxed">
                  {item}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p key={index} className="text-muted-foreground/90 leading-relaxed">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}
