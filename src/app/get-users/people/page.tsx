import { CampaignNav } from '@/components/get-users/campaign-nav';
import { CopyButton } from '@/components/ui/copy-button';
import { searchQueries } from '@/lib/acquire/channels';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

import { PeopleList } from '@/components/get-users/people-list';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your list',
  robots: { index: false, follow: false },
};

/**
 * Named people rather than counts.
 *
 * Optional on purpose, and the typed funnel stays. Somebody who has emailed two
 * hundred people is not going to enter two hundred rows to find out their reply
 * rate, and a tool that demands it before saying anything useful is one nobody
 * opens twice. Rows earn their place by being better, not by being required.
 */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Shell>
        <p className="eyebrow">Your list</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          You need an account first.
        </h1>
        <Link href="/register?intent=get-users" className="link mt-6 inline-block text-[0.9375rem]">
          Get a sign-in link
        </Link>
      </Shell>
    );
  }

  const campaign = await prisma.campaign.findFirst({
    where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
    orderBy: { createdAt: 'desc' },
    include: { prospects: { orderBy: { createdAt: 'desc' } } },
  });

  if (!campaign) {
    return (
      <Shell>
        <p className="eyebrow">Your list</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          No campaign open.
        </h1>
        <p className="mt-4 max-w-[50ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          The list belongs to a campaign, so it starts with the seven questions.
        </p>
        <Link href="/get-users?start=1" className="link mt-6 inline-block text-[0.9375rem]">
          Answer them
        </Link>
      </Shell>
    );
  }

  const queries = (campaign.positioning as { searchQueries?: string[] } | null)?.searchQueries;
  return (
    <Shell>
      <CampaignNav current="people" />
      <p className="eyebrow">Outreach tracker</p>
      <h1 className="display mt-3 text-4xl sm:text-5xl">People</h1>
      <details className="my-5 rounded-xl border bg-primary/[.04] px-5 py-4 text-sm">
        <summary className="cursor-pointer font-medium">Where to find {campaign.audience}</summary>
        <p className="my-3 text-muted-foreground">
          Try these searches in relevant communities. Read the discussion and check community rules
          before reaching out.
        </p>
        {(queries?.length ? queries : searchQueries(campaign)).map((q, i) => (
          <div key={i} className="flex items-center justify-between gap-4 border-t py-3">
            <span>{q}</span>
            <CopyButton text={q} />
          </div>
        ))}
      </details>
      <PeopleList
        campaignId={campaign.id}
        now={Date.now()}
        waitingOnly={(await searchParams).view === 'waiting'}
        initial={campaign.prospects.map(
          ({ id, name, url, channel, note, stage, contactedAt, repliedAt }) => ({
            id,
            name,
            url,
            channel,
            note,
            stage,
            contactedAt: contactedAt?.toISOString() ?? null,
            repliedAt: repliedAt?.toISOString() ?? null,
          }),
        )}
      />
    </Shell>
  );
}
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-measure px-5 pt-6 pb-16 [overflow-wrap:anywhere]">
      {children}
    </div>
  );
}
