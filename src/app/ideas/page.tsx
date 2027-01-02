import { marketingMeta } from '@/lib/marketing-meta';
import { HomeTabs } from '@/components/home/home-tabs';
import { IdeaLattice } from '@/components/idea-lattice';
import type { IdeaCardData } from '@/components/home/idea-card';
import { prisma } from '@/lib/prisma';
import { bucketQuitReasons } from '@/lib/ideas';

export const dynamic = 'force-dynamic';

export const metadata = marketingMeta(
  '/ideas',
  'Ideas',
  'Explore ideas by skill, budget and time to first revenue. Pick one to preview your first task.',
);

/**
 * Browsing, moved off the landing page.
 *
 * The first page is server-rendered so the grid has content before hydration
 * and so a visitor with JavaScript disabled can still read the library.
 */
async function loadFirstPage(): Promise<{
  ideas: IdeaCardData[];
  total: number;
}> {
  try {
    const [rows, total] = await Promise.all([
      prisma.ideaLibrary.findMany({
        where: { isActive: true },
        orderBy: [{ attemptCount: 'desc' }, { name: 'asc' }, { id: 'asc' }],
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
    throw new Error('Unable to load the idea library');
  }
}

export default async function IdeasPage() {
  const { ideas, total } = await loadFirstPage();

  return (
    <div>
      <section className="relative isolate overflow-hidden">
        <div className="mesh grain pointer-events-none absolute inset-0 -z-10" />

        {/*
          And it fades out at the bottom rather than stopping on a border. The
          hairline was the horizontal half of the same problem: a visible seam
          where the gradient ran out.
        */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-b from-transparent to-background" />

        {/*
          The object sits in the hero's empty right-hand column, which is
          otherwise dead space at desktop widths. Hidden below lg: at tablet
          and phone widths the copy uses the full measure and there is no
          column to put it in.

          Positioned rather than laid out, so it cannot affect the height of
          the text beside it or reflow anything when it resizes.
        */}
        <IdeaLattice className="pointer-events-none absolute right-[1%] top-1/2 hidden h-[21rem] w-[30rem] -translate-y-1/2 lg:block xl:right-[3%] xl:h-[23rem] xl:w-[36rem]" />

        <div className="relative mx-auto w-full max-w-measure px-5 pt-12 pb-8 sm:px-6 lg:pt-16 lg:pb-12">
          <p className="eyebrow">Idea library · {total} ideas</p>
          <h1 className="display mt-4 text-[clamp(2rem,8.65vw,4.35rem)] leading-none">
            What will you <em className="text-primary">build?</em>
          </h1>
          <p className="mt-4 max-w-[50ch] text-base leading-relaxed text-muted-foreground">
            See who would buy, what to build first and how to reach them.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-measure px-5 pb-12 sm:px-6">
        <HomeTabs initialIdeas={ideas} initialTotal={total} />
      </section>
    </div>
  );
}
