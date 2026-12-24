import { CampaignNav } from '@/components/get-users/campaign-nav';
import { funnelFromProspects } from '@/lib/acquire/prospects';
import type { Metadata } from 'next';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { FunnelView } from '@/components/get-users/funnel-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your funnel',
  robots: { index: false, follow: false },
};

/**
 * Reachable without a campaign, on purpose.
 *
 * "I already have users" is one of the two front-door buttons, and somebody who
 * takes it should not have to answer eight questions about a product they have
 * already shipped before finding out where their drop-off is. The numbers are
 * loaded from a campaign when one exists and typed in when it does not.
 */
export default async function FunnelPage() {
  const user = await getCurrentUser();

  const campaign = user
    ? await prisma.campaign.findFirst({
        where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          prospects: { select: { stage: true, contactedAt: true, repliedAt: true } },
          found: true,
          contacted: true,
          replied: true,
          conversations: true,
          trials: true,
          active: true,
          paying: true,
        },
      })
    : null;

  const { id, prospects, ...typed } = campaign ?? {
    id: undefined,
    prospects: [],
    found: 0,
    contacted: 0,
    replied: 0,
    conversations: 0,
    trials: 0,
    active: 0,
    paying: 0,
  };
  return (
    <div className="mx-auto w-full max-w-measure px-5 pt-6 pb-16">
      {id && <CampaignNav current="funnel" />}
      <FunnelView initial={typed} campaignId={id} tracked={funnelFromProspects(prospects)} />
    </div>
  );
}
