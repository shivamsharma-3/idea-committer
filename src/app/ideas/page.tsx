import type { Metadata } from 'next';
import { HomeTabs } from '@/components/home/home-tabs';
import type { IdeaCardData } from '@/components/home/idea-card';
import { prisma } from '@/lib/prisma';
import { bucketQuitReasons } from '@/lib/ideas';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ideas',
  description:
    'A researched library of things you can build solo and finish. Every idea shows how many people tried it and how many quit.',
};

/**
 * Browsing, moved off the landing page.
 *
 * The first page is server-rendered so the grid has content before hydration
 * and so a visitor with JavaScript disabled can still read the library.
 */
async function loadFirstPage(): Promise<{ ideas: IdeaCardData[]; total: number }> {
  try {
    const [rows, total] = await Promise.all([
      prisma.ideaLibrary.findMany({
        where: { isActive: true },
        orderBy: [{ attemptCount: 'desc' }, { createdAt: 'desc' }],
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
    return { ideas: [], total: 0 };
  }
}

export default async function IdeasPage() {
  const { ideas, total } = await loadFirstPage();

  return (
    <div className="mx-auto w-full max-w-[var(--measure)]">
      <section className="relative isolate overflow-hidden border-b px-5 py-16 sm:px-8 sm:py-20"><div className="mesh grain pointer-events-none absolute inset-0 -z-10" />
        <p className="eyebrow">The library</p>
        <h1 className="display mt-5 text-[clamp(2.25rem,7vw,4.5rem)]">Pick <span className="text-rich">one thing</span></h1>
        <p className="mt-6 max-w-[58ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Every entry here is something one person can build and finish. Choose from the
          researched library, have one generated around your skills and hours, or bring your own
          and have it scored.
        </p>
      </section>

      <section className="px-5 py-12 sm:px-8">
        <HomeTabs initialIdeas={ideas} initialTotal={total} />
      </section>
    </div>
  );
}
