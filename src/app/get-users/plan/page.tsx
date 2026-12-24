import { resolveFunnel } from '@/lib/acquire/prospects';
import { CampaignNav } from '@/components/get-users/campaign-nav';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { WeekView, type WeekDay } from '@/components/get-users/week-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your week',
  robots: { index: false, follow: false },
};

/**
 * The campaign's week of work.
 *
 * Needs a campaign, because the plan is written from the diagnosis and the
 * channel scoring rather than from the product alone - there is nothing
 * sensible to show somebody who has not answered the questions, and inventing a
 * generic week for them would be exactly the tip-generator this is not.
 */
export default async function CampaignPlanPage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Shell>
        <p className="eyebrow">Your week</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          You need an account first.
        </h1>
        <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Only so the plan is still here tomorrow. Email, no password, no card.
        </p>
        <Link href="/register?intent=get-users" className="link mt-6 inline-block text-[0.9375rem]">
          Get a sign-in link
        </Link>
      </Shell>
    );
  }

  const campaign = await prisma.campaign.findFirst({
    where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
    orderBy: { createdAt: 'desc' },
    include: {
      prospects: { select: { url: true, stage: true, contactedAt: true, repliedAt: true } },
      tasks: { orderBy: { dayNumber: 'asc' } },
    },
  });

  if (!campaign) {
    return (
      <Shell>
        <p className="eyebrow">Your week</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          Nothing to plan yet.
        </h1>
        <p className="mt-4 max-w-[50ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Tell us what you’re building and who it helps to get a week of outreach tasks.
        </p>
        <Link href="/get-users?start=1" className="link mt-6 inline-block text-[0.9375rem]">
          Plan my week
        </Link>
      </Shell>
    );
  }

  const { found, contacted, replied, conversations, trials, active, paying } = campaign;
  const { funnel } = resolveFunnel(
    { found, contacted, replied, conversations, trials, active, paying },
    campaign.prospects,
  );
  const links = campaign.prospects.flatMap((row) =>
    row.url && /^https?:\/\//i.test(row.url) && row.stage !== 'DEAD' ? [row.url] : [],
  );
  const days: WeekDay[] = campaign.tasks.map((task) => ({
    id: task.id,
    dayNumber: task.dayNumber,
    title: task.title,
    description: task.description,
    deliverable: task.deliverable,
    whyThisTask: task.whyThisTask,
    channel: task.channel,
    proofKind: task.proofKind,
    checks: task.checks,
    estimatedHours: task.estimatedHours,
    status: task.status,
    proofContent: task.proofContent,
    proofReviewNote: task.proofReviewNote,
  }));

  return (
    <Shell>
      <CampaignNav current="plan" />
      <WeekView
        key={campaign.id}
        campaignId={campaign.id}
        links={links}
        funnel={funnel}
        initial={days}
        firstGoal={campaign.firstGoal}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-measure px-5 pt-6 pb-16">{children}</div>;
}
