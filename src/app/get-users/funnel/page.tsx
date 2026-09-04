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

  return (
    <div className="mx-auto w-full max-w-measure px-6 py-14 sm:py-20">
      <FunnelView initial={campaign ?? undefined} />
    </div>
  );
}
