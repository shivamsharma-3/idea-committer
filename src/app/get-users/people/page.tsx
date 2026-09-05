import type { Metadata } from 'next';
import Link from 'next/link';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { funnelFromProspects } from '@/lib/acquire/prospects';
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
export default async function PeoplePage() {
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

  const funnel = funnelFromProspects(campaign.prospects);

  return (
    <Shell>
      <p className="eyebrow">Your list</p>
      <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
        The people, by name.
      </h1>
      <p className="mt-4 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Add them as you find them, and move them along as things happen. The funnel is then counted
        from real rows rather than from a number you remembered.
      </p>

      {campaign.prospects.length > 0 && (
        <p className="mt-5 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
          <span className="stat tabular-nums text-foreground">{funnel.found}</span> found ·{' '}
          <span className="stat tabular-nums text-foreground">{funnel.contacted}</span> contacted ·{' '}
          <span className="stat tabular-nums text-foreground">{funnel.replied}</span> replied ·{' '}
          <span className="stat tabular-nums text-foreground">{funnel.paying}</span> paying
        </p>
      )}

      <div className="mt-8">
        <PeopleList
          initial={campaign.prospects.map((row) => ({
            id: row.id,
            name: row.name,
            url: row.url,
            channel: row.channel,
            note: row.note,
            stage: row.stage,
          }))}
        />
      </div>

      <p className="mt-10 border-t pt-6 text-[0.875rem]">
        <Link href="/get-users/dashboard" className="link">
          Back to this week
        </Link>
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[48rem] px-6 py-14 sm:py-20">{children}</div>;
}
