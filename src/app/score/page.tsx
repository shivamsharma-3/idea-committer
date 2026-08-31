import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ScoreRunner } from '@/components/score-runner';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your score',
  robots: { index: false, follow: false },
};

/** Screen 2 for a custom idea (Tab C) or a generated one (Tab B). */
export default async function ScorePage({
  searchParams,
}: {
  searchParams: Promise<{ idea?: string }>;
}) {
  const { idea } = await searchParams;
  const text = (idea ?? '').trim();

  // Nothing to score. Send them back rather than showing an empty state.
  if (text.length < 20) redirect('/');

  return (
    <div className="mx-auto w-full max-w-[52rem] px-6 py-12 sm:py-16">
      <ScoreRunner ideaText={text.slice(0, 500)} />
    </div>
  );
}
