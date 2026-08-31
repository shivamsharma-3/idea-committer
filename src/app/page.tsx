import Link from 'next/link';
import { HomeTabs } from '@/components/home/home-tabs';
import type { IdeaCardData } from '@/components/home/idea-card';
import { prisma } from '@/lib/prisma';
import { bucketQuitReasons } from '@/lib/ideas';
import { loadStats } from '@/lib/stats';
import { HeroField } from '@/components/hero-field';
import { Reveal } from '@/components/ui/reveal';

export const dynamic = 'force-dynamic';

/**
 * Screen 1.
 *
 * The first page of the library is rendered on the server so the grid has
 * content before hydration, and so someone with JavaScript off can still read
 * the ideas.
 */
async function loadFirstPage(): Promise<{ ideas: IdeaCardData[]; total: number }> {
  try {
    const [rows, total] = await Promise.all([
      prisma.ideaLibrary.findMany({
        where: { isActive: true },
        orderBy: [{ attemptCount: 'desc' }, { name: 'asc' }],
        take: 24,
        include: {
          quitReasons: {
            select: { reason: true, category: true },
            take: 50,
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      prisma.ideaLibrary.count({ where: { isActive: true } }),
    ]);

    return {
      total,
      ideas: rows.map(({ quitReasons, successExamples, ...idea }) => ({
        ...idea,
        successExamples: Array.isArray(successExamples)
          ? (successExamples as IdeaCardData['successExamples'])
          : [],
        quitBreakdown: bucketQuitReasons(quitReasons),
      })),
    };
  } catch {
    // No database yet. The page still renders; the library is just empty.
    return { ideas: [], total: 0 };
  }
}

export default async function HomePage() {
  const [stats, { ideas, total }] = await Promise.all([loadStats(), loadFirstPage()]);

  return (
    <div className="mx-auto w-full max-w-[68rem] px-6">
      {/* ---- Live stats -------------------------------------------------- */}
      {stats.meaningful && (
        <div className="flex flex-wrap items-center gap-x-7 gap-y-1 border-b border-border/70 py-3 text-[0.8125rem] text-muted-foreground">
          <span>
            <span className="tabular-nums text-foreground">
              {stats.started.toLocaleString()}
            </span>{' '}
            sprints started
          </span>
          <span>
            <span className="tabular-nums text-foreground">
              {stats.completed.toLocaleString()}
            </span>{' '}
            completed
          </span>
          <span>
            <span className="tabular-nums text-foreground">
              {Math.round((stats.completionRate ?? 0) * 100)}%
            </span>{' '}
            completion rate
          </span>
          <span>
            <span className="tabular-nums text-foreground">{stats.quit.toLocaleString()}</span>{' '}
            quit
          </span>
        </div>
      )}

      {/* ---- Hero -------------------------------------------------------- */}
      <section className="relative pb-12 pt-16 sm:pt-24">
        {/*
          The lattice sits behind the copy and bleeds off the right edge. It is
          decorative and aria-hidden: the headline never depends on it, and it
          stops painting entirely when off-screen, in a hidden tab, or when the
          visitor has asked for reduced motion.
        */}
        <div
          className="pointer-events-none absolute -right-[16%] -top-[10%] hidden h-[36rem] w-[36rem] opacity-60 lg:block dark:opacity-40"
          aria-hidden
        >
          <HeroField />
          {/* Feathers the lattice into the page instead of cropping it. */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_30%,hsl(var(--background))_76%)]" />
        </div>

        <div className="relative max-w-[46rem]">
          <h1
            className="display text-gradient max-w-[18ch] text-balance text-[2.75rem] leading-[1.04] sm:text-[3.75rem]"
            style={{ animation: 'fade-up var(--dur-slower) var(--ease-out-expo) both' }}
          >
            Stop abandoning your ideas.
          </h1>
          <p
            className="mt-6 max-w-[40rem] text-[1.0625rem] leading-relaxed text-muted-foreground"
            style={{ animation: 'fade-up var(--dur-slower) var(--ease-out-expo) 120ms both' }}
          >
            Pick something real to build. Get a day-by-day plan with a deliverable attached to
            every single day. Prove you did each one. The plan does not move until you do.
          </p>
          <p
            className="mt-3 max-w-[40rem] text-[0.9375rem] leading-relaxed text-muted-foreground"
            style={{ animation: 'fade-up var(--dur-slower) var(--ease-out-expo) 220ms both' }}
          >
            Three skips. Proof required. A public record if you choose one and walk away.{' '}
            <Link href="/wall" className="link-underline text-foreground">
              The wall
            </Link>{' '}
            is not a threat, it is what the last few hundred attempts actually looked like.
          </p>
        </div>
      </section>

      {/* ---- Tabs -------------------------------------------------------- */}
      <Reveal as="section" className="pb-24" delay={120}>
        <HomeTabs initialIdeas={ideas} initialTotal={total} />
      </Reveal>
    </div>
  );
}
