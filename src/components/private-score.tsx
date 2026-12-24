'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ScoreRunner } from './score-runner';

import { takeIdea } from '@/lib/idea-handoff';
export function PrivateScore() {
  const [text, setText] = useState<string>();
  useEffect(() => {
    const value = takeIdea();
    setText((prev) => prev ?? value ?? '');
  }, []);
  if (text === undefined) return <p role="status">Opening your idea…</p>;
  if (text.length < 20)
    return (
      <section>
        <h1 className="display text-3xl">Choose an idea to score</h1>
        <p className="my-4">For privacy, a new tab or reload clears this draft.</p>
        <Link className="link" href="/ideas">
          Back to ideas
        </Link>
      </section>
    );
  return <ScoreRunner ideaText={text} />;
}
