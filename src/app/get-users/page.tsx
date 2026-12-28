import { marketingMeta } from '@/lib/marketing-meta';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Intake } from '@/components/get-users/intake';
import { SamplePlan } from '@/components/get-users/sample-plan';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export const metadata = marketingMeta(
  '/get-users',
  'Get users',
  'Building it is only half the job. Find the people who need it, reach them, and turn conversations into users.',
);

export default async function GetUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  const { start } = await searchParams;
  const user = await getCurrentUser();

  const activeCampaign = user
    ? await prisma.campaign.findFirst({
        where: {
          userId: user.id,
          status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] },
        },
        select: { id: true, product: true, audience: true, firstGoal: true },
      })
    : null;

  if (activeCampaign && start !== '1') {
    redirect('/get-users/dashboard');
  }

  if (start === '1') {
    if (!user) redirect('/register?intent=get-users');

    return (
      <div className="mx-auto w-full max-w-[44rem] px-6 py-14 sm:py-20">
        <Intake activeCampaign={activeCampaign} />
      </div>
    );
  }

  return (
    <div className="mesh">
      <div className="mx-auto w-full max-w-measure px-5 pb-16 pt-10 sm:px-8 sm:pt-16 lg:pt-20">
        <div className="mx-auto grid max-w-[34rem] items-center gap-10 min-[900px]:max-w-none min-[900px]:grid-cols-[1.06fr_1fr] lg:gap-16">
          <div>
            <p className="eyebrow flex items-center gap-3">
              <span className="h-px w-9 bg-primary" />
              Get users
            </p>
            <h1 className="display mt-6 text-[clamp(3rem,6.5vw,5.6rem)] leading-[1.02] tracking-[-.045em]">
              Find your first
              <br />
              <em className="text-primary">customers.</em>
            </h1>
            <p className="mt-5 max-w-[41ch] text-[1.0625rem] leading-relaxed text-muted-foreground sm:text-lg">
              Get a seven-day plan to find people who need your product, write personal invitations
              and track replies.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Button asChild size="lg">
                <Link href={user ? '/get-users?start=1' : '/register?intent=get-users'}>
                  Build my plan <ArrowRight data-arrow />
                </Link>
              </Button>
              <Link href="/get-users/funnel" className="link text-sm font-medium">
                Check my funnel
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              You choose who to contact. Nothing sends automatically.
            </p>
          </div>
          <SamplePlan />
        </div>
        <ol className="mt-12 grid gap-7 border-t pt-9 sm:grid-cols-3 lg:mt-20 lg:gap-14">
          {[
            [
              'Choose a channel',
              'Describe your audience and see where to look, with search phrases you can use today.',
            ],
            [
              'Start a conversation',
              'Save a note for each person, tailor your draft and see who may need a follow-up.',
            ],
            [
              'Learn from replies',
              'Compare each step from first contact to payment and pick one change to test.',
            ],
          ].map(([title, detail], i) => (
            <li key={title}>
              <span className="eyebrow">0{i + 1}</span>
              <h2 className="display mt-3 text-2xl">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
