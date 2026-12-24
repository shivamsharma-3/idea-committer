import type { Metadata } from 'next';
import { PrivateScore } from '@/components/private-score';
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
  searchParams: Promise<{ idea?: string | string[] }>;
}) {
  const { idea } = await searchParams;
  const text = typeof idea === 'string' ? idea.trim() : '';

  return (
    <div className="mx-auto w-full max-w-[52rem] px-6 py-12 sm:py-16">
      {text.length >= 20 ? <ScoreRunner ideaText={text.slice(0, 500)} /> : <PrivateScore />}
    </div>
  );
}
