'use client';

import { useState } from 'react';
import { toBlocks } from '@/lib/prose';

export function TaskSteps({ text, active }: { text: string; active: boolean }) {
  const [checked, setChecked] = useState<string[]>([]);
  const blocks = toBlocks(text);
  const total = blocks.reduce(
    (sum, block) => sum + (block.kind === 'steps' ? block.items.length : 0),
    0,
  );
  return (
    <section className="mt-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="display text-[1.65rem]">Instructions</h2>
        {active && total > 0 && (
          <span role="status" className="text-xs text-primary">
            {checked.length} of {total} steps checked
          </span>
        )}
      </div>
      {active && total > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          This checklist resets on reload. Submit proof to record your work.
        </p>
      )}
      <div className="mt-4 space-y-4 text-[.9375rem] leading-relaxed">
        {blocks.map((block, i) =>
          block.kind === 'paragraph' ? (
            <p key={i}>{block.text}</p>
          ) : (
            <ol key={i} className="divide-y border-y">
              {block.items.map((item, j) => {
                const key = `${i}-${j}`;
                return (
                  <li key={key}>
                    {active ? (
                      <label className="flex cursor-pointer items-start gap-3 py-4">
                        <input
                          type="checkbox"
                          className="mt-1 size-4 shrink-0 accent-primary"
                          checked={checked.includes(key)}
                          onChange={(event) =>
                            setChecked(
                              event.target.checked
                                ? [...checked, key]
                                : checked.filter((k) => k !== key),
                            )
                          }
                        />
                        <span className={checked.includes(key) ? 'text-muted-foreground' : ''}>
                          {item}
                        </span>
                      </label>
                    ) : (
                      <p className="py-3">
                        {j + 1}. {item}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          ),
        )}
      </div>
    </section>
  );
}
