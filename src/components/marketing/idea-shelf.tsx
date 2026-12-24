import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import styles from './landing.module.css';

const selections = [
  {
    name: 'Notion template pack',
    type: 'Templates',
    description:
      'Bundle a client brief, a shot list and a delivery checklist for freelance photographers.',
  },
  {
    name: 'Niche job board',
    type: 'Software',
    description: 'Collect remote editing jobs in one place and charge studios to post an opening.',
  },
  {
    name: 'Paid newsletter for one industry',
    type: 'Writing',
    description: 'Turn supplier news and regional events into a weekly briefing for café owners.',
  },
];

export async function featuredIdeas() {
  const rows = await prisma.ideaLibrary
    .findMany({
      where: { isActive: true, name: { in: selections.map((s) => s.name) } },
      select: { id: true, name: true },
      orderBy: { id: 'asc' },
    })
    .catch(() => []);
  return selections.flatMap((choice, index) => {
    const match = rows.find((row) => row.name === choice.name);
    return match ? [{ ...choice, id: match.id, index }] : [];
  });
}

function Study({ index }: { index: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 106"
      className={styles.study}
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle cx="90" cy="53" r="47" opacity=".32" strokeDasharray="1 5" />
      <path d="M22 80H158M40 86h100M90 3v9M90 94v9M34 53h9m94 0h9" opacity=".34" />
      <g className={styles.object} strokeWidth="1.5" fill="var(--stock)">
        {index === 0 && (
          <>
            <path d="m44 69 55-32 36 20-55 33Z" />
            <path d="m44 60 55-32 36 20-55 33Z" />
            <path d="m44 51 55-32 36 20-55 33Z" />
            <path d="m57 51 42-25 7 4-42 25Z" fill="currentColor" fillOpacity=".25" />
            <path d="m71 58 23-14m-18 17 23-14m-18 17 17-10" />
            <path d="m101 40 11-7 11 6-12 7Z" fill="var(--gold)" stroke="var(--gold)" />
          </>
        )}
        {index === 1 && (
          <>
            <path d="M79 33v-7q0-5 5-5h12q5 0 5 5v7h-4v-7H83v7Z" />
            <rect x="48" y="33" width="84" height="47" rx="7" />
            <path
              d="M54 34h72q6 0 6 6v9q-14 12-42 12T48 49v-9q0-6 6-6Z"
              fill="currentColor"
              fillOpacity=".1"
            />
            <path d="M51 45Q90 72 129 45" strokeDasharray="1 3" opacity=".65" />
            <path d="M63 34v46m5-46v46m44-46v46m5-46v46" />
            <rect
              x="85"
              y="55"
              width="10"
              height="11"
              rx="2"
              fill="var(--gold)"
              stroke="var(--gold)"
            />
          </>
        )}
        {index === 2 && (
          <>
            <path d="M47 44 90 14l43 30v36H47Z" fill="currentColor" fillOpacity=".13" />
            <path d="M58 62V26h64v36L90 78Z" />
            <path d="M67 35h44m-44 5h23m-23 5h23m-23 5h31" />
            <path d="M47 44 90 69l43-25v36H47Z" />
            <path d="M47 80 83 58q7-4 14 0l36 22Z" />
            <circle cx="90" cy="63" r="6" fill="var(--gold)" stroke="var(--gold)" />
          </>
        )}
      </g>
    </svg>
  );
}

export function IdeaShelf({
  ideas,
  count,
}: {
  ideas: Awaited<ReturnType<typeof featuredIdeas>>;
  count: number | null;
}) {
  if (!ideas.length) return null;
  return (
    <section aria-labelledby="shelf-title" className="seam-top seam-bottom bg-muted/25">
      <div className="mx-auto max-w-measure px-5 py-14 sm:px-6 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="eyebrow">Idea library</p>
            <h2 id="shelf-title" className={styles.heading}>
              Pick a starting point.
            </h2>
          </div>
          <Link href="/ideas" className={styles.inlineLink}>
            Explore {count ? `all ${count} ideas` : 'the library'}{' '}
            <ArrowRight aria-hidden size={17} />
          </Link>
        </div>
        <div className={styles.picks}>
          {ideas.map((idea) => (
            <Link
              key={idea.id}
              prefetch={false}
              href={`/begin?idea=${encodeURIComponent(idea.id)}`}
              className={styles.pick}
            >
              <div className={styles.art}>
                <Study index={idea.index} />
              </div>
              <div className={styles.caption}>
                <span className="eyebrow">{idea.type}</span>
                <h3 className="display">
                  {idea.name} <ArrowUpRight aria-hidden size={17} />
                </h3>
                <p>{idea.description}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
