import { marketingMeta } from '@/lib/marketing-meta';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, LibraryBig } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { MAX_SPRINT_DAYS, MIN_SPRINT_DAYS } from '@/lib/phases';
import { Hourglass } from '@/components/marketing/hourglass';
import { SampleSprint } from '@/components/marketing/sample-sprint';
import { CommitmentGuide } from '@/components/marketing/commitment-guide';
import { FirstReaders } from '@/components/marketing/first-readers';
import { featuredIdeas, IdeaShelf } from '@/components/marketing/idea-shelf';
import styles from '@/components/marketing/landing.module.css';
import { loadStats } from '@/lib/stats';

export const dynamic = 'force-dynamic';

export const metadata = marketingMeta(
  '/',
  'Off Paper · Give your idea a launch date',
  'Turn your idea into a daily launch plan, submit proof of your work and find your first users. Preview your first task for free.',
);
const steps = [
  [
    'Pick one idea',
    'Bring your own or choose from the library. Decide how much time you can give it each day.',
  ],
  [
    'Finish one task a day',
    'Submit a link, notes or a recording. See what passed and what to fix.',
  ],
  ['Find your first users', 'Your last few tasks help you invite people to try what you built.'],
];

export default async function LandingPage() {
  const [stats, count, ideas] = await Promise.all([
    loadStats(),
    prisma.ideaLibrary.count({ where: { isActive: true } }).catch(() => null),
    featuredIdeas(),
  ]);
  return (
    <>
      <section data-landing className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_73%_44%,hsl(var(--primary)/.07),transparent_51%),radial-gradient(ellipse_at_18%_70%,hsl(var(--ochre)/.04),transparent_50%)]" />
        <div className="mx-auto grid max-w-measure items-center gap-3 px-5 pb-5 pt-12 sm:px-6 md:grid-cols-[1.14fr_1fr] md:gap-6 md:py-16 lg:py-[clamp(4.5rem,7vw,7rem)]">
          <div className="relative z-10">
            <p className={`eyebrow enter ${styles.kicker}`}>
              <span aria-hidden />
              {MIN_SPRINT_DAYS}–{MAX_SPRINT_DAYS} day sprints
            </p>
            <h1 className={`enter ${styles.headline}`}>
              Give your idea <em>a launch date.</em>
            </h1>
            <p className={`enter ${styles.promise}`}>
              Get one clear task each day, feedback on what you build, and a plan to reach your
              first users.
            </p>
            <div className="enter mt-8 flex flex-col gap-3 min-[460px]:flex-row min-[460px]:flex-wrap">
              <Link
                href="/begin"
                className="cta block-ink inline-flex min-h-[3.25rem] items-center justify-center gap-5 px-6 text-[.9375rem] font-semibold md:gap-2 md:px-3 lg:gap-5 lg:px-6"
              >
                <span aria-hidden className="cta-fill" />
                <span data-label>Start with my idea</span>
                <ArrowRight className="size-[18px]" data-arrow />
              </Link>
              <Link
                href="/ideas"
                className="inline-flex min-h-[3.25rem] items-center justify-center gap-2.5 rounded-xl border border-primary/35 bg-background/55 px-5 text-[.9375rem] font-medium transition-colors hover:border-primary hover:bg-primary/5 md:px-3 lg:px-5"
              >
                <LibraryBig className="size-[17px] text-primary" />
                {count ? `Browse ${count} ideas` : 'Browse ideas'}
              </Link>
            </div>
            <p className="mt-4 flex items-center gap-2 text-[.8125rem] text-muted-foreground">
              <Check className="size-4 text-primary" />
              Preview day one free. No signup needed.
            </p>
          </div>
          <div className="mx-auto w-[75%] max-w-[19rem] md:w-full md:max-w-none">
            <Hourglass />
          </div>
        </div>
      </section>
      <section className="seam-top seam-bottom overflow-x-clip bg-muted/25">
        <div className="mx-auto grid max-w-measure items-center gap-10 px-5 py-14 sm:px-6 md:grid-cols-2 lg:gap-20 lg:py-20">
          <div>
            <p className="eyebrow">How it works</p>
            <h2 className="display mt-4 text-[clamp(2.25rem,4vw,3.45rem)] leading-[1.03]">
              Inside a sprint.
            </h2>
            <ol className="mt-7 divide-y">
              {steps.map(([title, desc], i) => (
                <li key={title} className="flex items-baseline gap-5 py-5 last:pb-0">
                  <span className="stat shrink-0 whitespace-nowrap text-xs text-primary">
                    0{i + 1}
                  </span>
                  <div>
                    <h3 className="text-base font-semibold">{title}</h3>
                    <p className="mt-1 max-w-[43ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                      {desc}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <SampleSprint />
        </div>
      </section>
      <FirstReaders />
      <IdeaShelf ideas={ideas} count={count} />
      <CommitmentGuide stats={stats} />
      <section className="seam-top bg-primary/[.06]">
        <div className="mx-auto flex max-w-measure flex-wrap items-center justify-between gap-6 px-5 py-12 sm:px-6">
          <div>
            <h2 className="display text-3xl sm:text-4xl">What will you launch?</h2>
            <p className="mt-2 text-[.9375rem] text-muted-foreground">
              Bring a rough idea and see your first task for free.
            </p>
          </div>
          <Link
            href="/begin"
            className="group inline-flex min-h-12 items-center gap-3 rounded-xl border border-primary/40 px-5 font-medium text-primary hover:bg-primary/5"
          >
            Preview my sprint
            <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>
      </section>
    </>
  );
}
