import { cookies } from 'next/headers';
import { guideFor } from '@/lib/business-guide';
import { savedBrief } from '@/lib/acquire/brief';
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
  searchParams: Promise<{ start?: string; idea?: string; sprint?: string; edit?: string }>;
}) {
  const { start, idea, sprint, edit } = await searchParams;
  const user = await getCurrentUser();

  const activeCampaign = user
    ? await prisma.campaign.findFirst({
        where: {
          userId: user.id,
          status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] },
        },
        select: {
          id: true,
          updatedAt: true,
          product: true,
          audience: true,
          firstGoal: true,
          problem: true,
          alternative: true,
          idealUsers: true,
          stage: true,
          pricing: true,
          userCount: true,
          positioning: true,
        },
      })
    : null;

  if (activeCampaign && start !== '1') {
    redirect('/get-users/dashboard');
  }

  if (start === '1') {
    const valid = (s?: string) => !!s && /^[0-9a-f-]{36}$/i.test(s);
    if (!user)
      redirect(valid(idea) ? '/get-users/remember?idea=' + idea : '/register?intent=get-users');
    const remembered = (await cookies()).get('op-idea')?.value;
    const sourceId = idea ?? (!sprint && !edit ? remembered : undefined);
    const project = valid(sprint)
      ? await prisma.sprint.findFirst({
          where: { id: sprint, userId: user.id },
          select: { idea: true, ideaText: true, commitment: true },
        })
      : null;
    const selected =
      project?.idea ??
      (valid(sourceId)
        ? await prisma.ideaLibrary.findFirst({ where: { id: sourceId, isActive: true } })
        : null);
    const guide = selected ? guideFor(selected) : null;
    const initial =
      edit === '1' && activeCampaign
        ? {
            product: activeCampaign.product,
            audience: activeCampaign.audience,
            problem: activeCampaign.problem,
            alternative: activeCampaign.alternative,
            idealUsers: activeCampaign.idealUsers,
            pricing: activeCampaign.pricing,
            stage: activeCampaign.stage,
            userCount: String(activeCampaign.userCount),
            business: savedBrief(activeCampaign.positioning),
          }
        : selected && guide
          ? {
              product: (selected.name + '. ' + selected.description).slice(0, 600),
              audience: guide.audience.slice(0, 300),
              problem: guide.problem.slice(0, 600),
              alternative: guide.alternative.slice(0, 600),
              idealUsers: guide.venue.slice(0, 300),
              business: {
                buyer: guide.buyer.slice(0, 300),
                publish: guide.publish,
                venue: guide.venue.slice(0, 300),
              },
            }
          : project
            ? { product: (project.ideaText || project.commitment).slice(0, 600) }
            : undefined;

    return (
      <div className="mx-auto w-full max-w-[44rem] px-6 py-14 sm:py-20">
        <Intake
          key={sprint ?? sourceId ?? edit ?? 'fresh'}
          initial={initial}
          editing={edit === '1' && !!activeCampaign}
          activeCampaign={
            activeCampaign
              ? {
                  id: activeCampaign.id,
                  version: activeCampaign.updatedAt.toISOString(),
                  product: activeCampaign.product,
                  audience: activeCampaign.audience,
                  firstGoal: activeCampaign.firstGoal,
                }
              : null
          }
        />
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
