import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { ScoreRunner } from '@/components/score-runner';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your score',
  robots: { index: false, follow: false },
};

/** Screen 2 for a library idea. Two questions, then the score. */
export default async function LibraryScorePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const idea = await prisma.ideaLibrary.findFirst({
    where: { id, isActive: true },
    select: {
      id: true,
      name: true,
      description: true,
      difficulty: true,
      requiredSkills: true,
    },
  });

  if (!idea) notFound();

  return (
    <div className="mx-auto w-full max-w-[52rem] px-6 py-12 sm:py-16">
      <ScoreRunner
        ideaText={`${idea.name}. ${idea.description}`}
        library={{
          id: idea.id,
          name: idea.name,
          description: idea.description,
          difficulty: idea.difficulty,
          primarySkill: idea.requiredSkills[0] ?? null,
        }}
      />
    </div>
  );
}
