'use client';

import { useState } from 'react';
import type { StallReason } from '@prisma/client';
import { RECOVERY, STALL_LABEL } from '@/lib/blockers';
import { Sprout } from 'lucide-react';

export function ResetGuide() {
  const [key, choose] = useState<StallReason>('NOT_ENOUGH_TIME');
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-7">
      <div className="flex items-center gap-2">
        <Sprout size={17} className="text-primary" />
        <p className="eyebrow">Try a smaller step</p>
      </div>
      <h2 className="display mt-4 text-3xl">What got in the way?</h2>
      <div className="my-5 flex flex-wrap gap-2">
        {(Object.keys(RECOVERY) as StallReason[]).map((k) => (
          <button
            key={k}
            onClick={() => choose(k)}
            aria-pressed={key === k}
            className="rounded-full border px-3 py-2 text-[.8125rem] text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {STALL_LABEL[k]}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="border-t pt-5">
        <h3 className="font-medium text-primary">{RECOVERY[key].step}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {RECOVERY[key].example}
        </p>
      </div>
    </section>
  );
}
