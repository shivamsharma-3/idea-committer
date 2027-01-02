import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { guideFor } from '@/lib/business-guide';
import { Button } from '@/components/ui/button';
import { COST_LABEL, DIFFICULTY_LABEL } from '@/lib/idea-display';
import { ArrowRight, ArrowLeft, ChevronDown } from 'lucide-react';
export const dynamic = 'force-dynamic';
export default async function Guide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[\da-f-]{36}$/i.test(id)) notFound();
  const idea = await prisma.ideaLibrary.findFirst({ where: { id, isActive: true } });
  if (!idea) notFound();
  const g = guideFor(idea);
  const sections = [
    [
      'Build the first version',
      [
        [
          '01 · Check the problem',
          'Ask three potential users to walk through their last attempt. How much time or money did it cost? If nobody can recall a real example, narrow the audience before building.',
        ],
        ['02 · Make a sample', g.pilot + '. ' + g.build],
        [
          '03 · Watch it in use',
          'Give the sample to one person without a tutorial. Record where they stop, fix the first obstacle and repeat with a second person.',
        ],
        [
          '04 · Decide whether to continue',
          'Ask the buyer for a concrete next step, such as a paid trial or an introduction to the budget owner. If interest stops at compliments, revise the offer.',
        ],
      ],
    ],
    [
      'Resources and costs',
      [
        ['Skills', idea.requiredSkills.join(' · ') || 'Check your skills against the sample below'],
        ['What you need', g.needs],
        ['Free starting point', g.free],
        ['Costs to check', g.costs],
        ['Optional upgrade', g.optional],
      ],
    ],
    [
      'Reach the first buyer',
      [
        [
          'Where to publish',
          'Start with ' + g.publish + '. Show a result, the scope and one clear next step.',
        ],
        [
          'Where to promote',
          'Look in ' +
            g.venue +
            '. Find recent questions about the problem and check community rules.',
        ],
        [
          'How to introduce it',
          'Share one useful example in context. Ask “How do you handle this today? I have a small example. Would you like to try it?” Send a link only if invited.',
        ],
        [
          'How to charge',
          g.offer +
            '. Set a floor using delivery time, fees and direct costs. Quote the scope and price before starting.',
        ],
      ],
    ],
  ] as const;
  return (
    <section className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-16 [overflow-wrap:anywhere]">
      <Link className="inline-flex items-center gap-2 text-sm text-primary" href="/ideas">
        <ArrowLeft className="size-4" />
        Idea library
      </Link>
      <p className="eyebrow mt-10">
        Business guide · {DIFFICULTY_LABEL[idea.difficulty]} · {COST_LABEL[idea.upfrontCost]}
      </p>
      <h1 className="display mt-4 max-w-[22ch] text-balance text-4xl sm:text-6xl">{idea.name}</h1>
      <p className="mt-5 max-w-[65ch] leading-relaxed text-muted-foreground">{idea.description}</p>
      <div className="mt-9 grid gap-8 border-y py-7 sm:grid-cols-2">
        {[
          ['Who uses it', g.audience],
          ['Who pays', g.buyer],
          ['Problem to verify', g.problem],
          ['What they may use now', g.alternative],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="eyebrow">{label}</p>
            <p className="mt-2 font-medium">{value}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        These are starting assumptions. Check them with potential buyers before spending money.
      </p>
      <div className="my-9 rounded-2xl border border-primary/20 bg-primary/[.06] p-6 sm:p-8">
        <p className="eyebrow">Your first experiment</p>
        <h2 className="display mt-3 text-3xl">{g.pilot}</h2>
        <p className="mt-3 max-w-[60ch] text-sm leading-relaxed">
          A sample lets someone judge the result before you invest in the full product. Ask what
          they would replace and who approves the purchase.
        </p>
      </div>
      {sections.map(([name, items], i) => (
        <details key={name} className="group border-t" open={i === 0}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-5 text-xl font-medium">
            {name}
            <ChevronDown className="size-5 group-open:rotate-180" />
          </summary>
          <dl className="space-y-5 pb-7">
            {items.map(([k, v]) => (
              <div key={k} className="grid gap-1 sm:grid-cols-[13rem_1fr]">
                <dt className="font-medium text-primary">{k}</dt>
                <dd className="text-sm leading-relaxed text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
      {idea.sourceUrl && /^https:\/\//.test(idea.sourceUrl) && (
        <a
          href={idea.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="link inline-block py-4 text-sm"
        >
          Read the original source ↗
        </a>
      )}
      <div className="flex flex-wrap gap-4 border-t pt-7">
        <Button asChild>
          <Link href={'/begin?idea=' + id}>
            Start building <ArrowRight />
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link prefetch={false} href={'/get-users?start=1&idea=' + id}>
            Find customers
          </Link>
        </Button>
      </div>
    </section>
  );
}
