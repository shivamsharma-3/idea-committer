import { z } from 'zod';
import { levels } from '@/lib/purchase-evidence';

const schema = z.array(
  z.object({
    level: z.enum(levels),
    name: z.string(),
    detail: z.string(),
    pilot: z.string(),
    sources: z.array(
      z.object({
        label: z.string(),
        url: z.string().url().startsWith('https://'),
      }),
    ),
  }),
);
const categories = ['Validated', 'Promising', 'Emerging'] as const;
const leads = z.array(
  z.object({
    task: z.string(),
    accounts: z.number(),
    observationDays: z.number(),
    reason: z.string(),
    sources: z.array(
      z.object({
        product: z.string(),
        date: z.string(),
        url: z.string().url().startsWith('https://appsumo.com/'),
      }),
    ),
  }),
);
const pipeline = z.object({
  Validated: leads,
  Promising: leads,
  Emerging: leads,
});
const copy = [
  'A recurring problem with no matching spend signal.',
  'Related spending, listed prices, or proposed budgets.',
  'Two distinct purchase-marked accounts stating the same buying purpose, or recorded payments from two agencies.',
];
export function EvidenceView({ run }: { run: { createdAt: Date; props: unknown } | null }) {
  const tiers = pipeline.safeParse(
    (run?.props as { opportunities?: unknown } | null)?.opportunities,
  );
  const parsed = schema.safeParse((run?.props as { evidence?: unknown } | null)?.evidence);
  if (!run || !parsed.success)
    return (
      <p className="py-8 text-muted-foreground">
        No research report yet. The next successful market scan will appear here.
      </p>
    );
  return (
    <section>
      <div className="mb-6 border-y py-4 text-sm text-muted-foreground">
        Research from {run.createdAt.toISOString().slice(0, 10)} · Review only. Evidence applies to
        existing offers. Buyer type is inferred from reviews. Each proposed pilot still needs a
        paying customer.
      </div>
      {tiers.success && (
        <section className="mb-10">
          <h2 className="display text-3xl">Software opportunities</h2>
          <p className="my-3 text-sm text-muted-foreground">
            Last 30 days · Only validated tasks that pass commercial checks can enter the public
            library.
          </p>
          {categories.map((category) => (
            <details key={category} className="border-t py-4" open={category === 'Promising'}>
              <summary className="cursor-pointer font-semibold">
                {category} · {tiers.data[category].length}
              </summary>
              {!tiers.data[category].length && <p className="pt-3 text-sm">No matches yet.</p>}
              {tiers.data[category].map((item) => (
                <article key={item.task} className="mt-4 border-l pl-4">
                  <h3 className="font-semibold">{item.task}</h3>
                  <p className="text-sm text-muted-foreground">
                    {item.accounts} {item.accounts === 1 ? 'buyer' : 'buyers'} · Seen on{' '}
                    {item.observationDays} {item.observationDays === 1 ? 'day' : 'days'}
                  </p>
                  <p className="my-2 text-sm">{item.reason}</p>
                  {item.sources.map((source) => (
                    <a
                      key={source.url}
                      className="mr-4 text-sm text-primary underline"
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {source.product} · {source.date}
                    </a>
                  ))}
                </article>
              ))}
            </details>
          ))}
          <h2 className="display mt-10 text-3xl">Supporting market research</h2>
        </section>
      )}
      {levels
        .map((level, i) => {
          const items = parsed.data.filter((row) => row.level === level);
          return (
            <section key={level} className="mb-10 grid gap-5 md:grid-cols-[17rem_1fr]">
              <div>
                <span className="eyebrow">
                  0{i + 1} / {items.length} signals
                </span>
                <h2 className="display mt-2 text-3xl">
                  {['Demand signals', 'Related spending', 'Recorded purchases'][i]}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">{copy[i]}</p>
              </div>
              <div className="divide-y border-y">
                {items.length === 0 && <p className="py-4">No matches this run.</p>}
                {items.map((row) => (
                  <details key={row.name + '-' + row.sources[0]?.url} className="py-4">
                    <summary className="cursor-pointer font-semibold">
                      {row.name}
                      <span className="mt-1 block text-sm font-normal text-muted-foreground">
                        {row.detail}
                      </span>
                    </summary>
                    <p className="my-3 text-sm">{row.pilot}</p>
                    <div className="flex flex-wrap gap-3">
                      {row.sources.map((s, i) => (
                        <a
                          key={s.url}
                          className="text-sm text-primary underline"
                          target="_blank"
                          rel="noreferrer"
                          href={s.url}
                        >
                          {i + 1}. {s.label}
                        </a>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          );
        })
        .reverse()}
    </section>
  );
}
