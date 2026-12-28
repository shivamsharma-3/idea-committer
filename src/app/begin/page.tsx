import { marketingMeta } from '@/lib/marketing-meta';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BeginFlow } from '@/components/begin-flow';

export const dynamic = 'force-dynamic';

export const metadata = marketingMeta(
  '/begin',
  'Preview your first day',
  'Answer four questions to see a suggested first task and a timeline for your project.',
);

/**
 * The front door.
 *
 * Anyone who already has a sprint running is sent to it rather than being
 * offered a second one. Starting two at once is not a feature - it is the
 * first way somebody finishes neither, and this product exists to stop that.
 */
export default async function BeginPage({
  searchParams,
}: {
  searchParams: Promise<{ idea?: string; draft?: string }>;
}) {
  const user = await getCurrentUser();

  if (user) {
    const sprint = await prisma.sprint.findFirst({
      where: {
        userId: user.id,
        status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] },
      },
    });
    if (sprint) redirect('/dashboard');
  }

  const { idea, draft } = await searchParams;
  const selected =
    idea && typeof idea === 'string' && /^[0-9a-f-]{36}$/i.test(idea)
      ? await prisma.ideaLibrary.findFirst({
          where: { id: idea, isActive: true },
          select: { id: true, name: true, description: true },
        })
      : null;
  if (idea && !selected)
    return (
      <section className="mx-auto max-w-xl px-5 py-20">
        <h1 className="display text-4xl">This idea is no longer available.</h1>
        <Link href="/ideas" className="link mt-6 inline-block">
          Return to the library
        </Link>
      </section>
    );
  return (
    <div className="mx-auto w-full max-w-[44rem] px-5 py-8 sm:px-6 sm:py-14">
      <div className="rounded-2xl border bg-card p-4 shadow-md sm:p-8">
        <BeginFlow
          key={selected?.id ?? draft ?? 'own'}
          signedIn={!!user}
          selected={selected}
          fromDraft={draft === '1'}
        />
      </div>
    </div>
  );
}
