import type { Metadata } from 'next';
import { HomeTabs } from '@/components/home/home-tabs';
import { IdeaCarousel } from '@/components/idea-carousel';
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
    <div>
      {/*
        Full-bleed, with the measure applied to the content inside rather than
        to the section. The whole page used to sit in one max-w-measure
        wrapper, which meant the mesh ended in a hard vertical edge down each
        side - two lines running the height of the hero with plain background
        beyond them. A background gradient has to reach the viewport edge or
        not be there at all.
      */}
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
        <IdeaCarousel className="pointer-events-none absolute right-[4%] top-1/2 hidden h-[26rem] w-[26rem] -translate-y-1/2 lg:block xl:right-[8%] xl:h-[30rem] xl:w-[30rem]" />

        <div className="relative mx-auto w-full max-w-measure px-5 py-16 sm:px-8 sm:py-20">
          <p className="eyebrow">The library</p>
          <h1 className="display mt-5 text-[clamp(2.25rem,7vw,4.5rem)]">
            Pick <span className="text-rich">one thing</span>
          </h1>
          <p className="mt-6 max-w-[46ch] text-[1rem] leading-relaxed text-muted-foreground">
            Everything here is buildable by one person and finishable. Pick one, have one
            generated, or bring your own.
          </p>

          {/*
            The verification caveat, said once.

            It used to be baked into every card's source line, so a reader saw
            "pending human verification" 27 times before reaching the bottom of
            the page. Repeated that often it stops reading as candour and starts
            reading as an unfinished product. Once, up front, where it frames
            the whole library, is both more honest and less noisy.
          */}
          <p className="mt-5 max-w-[52ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            Ideas are researched automatically twice a day from public sources and are not
            individually checked by a person. Cards say where they came from, and the tried
            and quit numbers underneath them are real.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-measure px-5 py-12 sm:px-8">
        <HomeTabs initialIdeas={ideas} initialTotal={total} />
      </section>
    </div>
  );
}
