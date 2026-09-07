import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Intake } from '@/components/get-users/intake';
import { FunnelObject } from '@/components/get-users/funnel-object';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Get users',
  description:
    'Building it is only half the job. Find the people who need it, reach them, and turn conversations into users.',
};

export default async function GetUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  const { start } = await searchParams;
  const user = await getCurrentUser();

  const activeCampaign = user
    ? await prisma.campaign.findFirst({
        where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
        select: { id: true, product: true, audience: true, firstGoal: true },
      })
    : null;

  if (start === '1') {
    if (!user) {
      return (
        <div className="mx-auto w-full max-w-[44rem] px-6 py-14 sm:py-20">
          <p className="eyebrow">Get users</p>
          <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
            You need an account first.
          </h1>
          <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            Only so the plan is still here tomorrow. Email, no password, no card.
          </p>
          <Link href="/register?intent=get-users" className="link mt-6 inline-block text-[0.9375rem]">
            Get a sign-in link
          </Link>
        </div>
      );
    }

    return (
      <div className="mx-auto w-full max-w-[44rem] px-6 py-14 sm:py-20">
        <Intake />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-measure px-6 pt-8 pb-16 sm:pt-12 sm:pb-24">
      {activeCampaign && (
        <div className="mb-8 rounded-lg border border-primary/30 bg-primary/5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-semibold">
                Active Campaign Open
              </p>
              <h2 className="display-lower mt-1 text-[1.125rem]">
                {activeCampaign.firstGoal || activeCampaign.product}
              </h2>
              <p className="text-[0.875rem] text-muted-foreground mt-0.5">
                Target: {activeCampaign.audience}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/get-users/dashboard"
                className="cta block-ink inline-flex items-center gap-3 px-4 py-2 text-[0.8125rem]"
              >
                <span className="cta-fill" aria-hidden />
                <span className="font-mono uppercase tracking-wider" data-label>
                  View Dashboard
                </span>
                <ArrowRight className="size-3.5" data-arrow />
              </Link>
              <Link
                href="/get-users/plan"
                className="cta cta-quiet inline-flex items-center gap-2 border border-border px-4 py-2 font-mono text-[0.75rem] uppercase tracking-wider"
              >
                <span className="cta-fill" aria-hidden />
                <span data-label>7-Day Plan</span>
              </Link>
            </div>
          </div>
        </div>
      )}
      {/*
        ---- Hero ----

        Two columns from lg, one below it. The object is the funnel this page
        is about, so on a phone it is not decoration that can be dropped - but
        it is also not worth 300px of vertical scroll before the first
        sentence, so below sm it goes and the copy runs full width.
      */}
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <p className="eyebrow">The other half</p>

          <h1 className="display mt-5 max-w-[14ch] text-balance text-[clamp(2.25rem,6vw,4rem)] leading-[1.04]">
            Get your first users
          </h1>

          <p className="mt-6 max-w-[42ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
            Building it is only half the job. This finds the people who need it, works out where
            they already are, and turns conversations into users.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/get-users?start=1"
              className="cta block-ink inline-flex items-center gap-5 border border-transparent px-5 py-3"
            >
              <span className="cta-fill" aria-hidden />
              <span className="font-mono text-[0.75rem] uppercase tracking-[0.13em]" data-label>
                Start
              </span>
              <ArrowRight className="size-3.5" data-arrow />
            </Link>

            <Link
              href="/get-users/funnel"
              className="cta cta-quiet inline-flex items-center justify-center border border-border px-5 py-3 font-mono text-[0.75rem] uppercase tracking-[0.13em]"
            >
              <span className="cta-fill" aria-hidden />
              <span data-label>I already have users</span>
            </Link>
          </div>
        </div>

        {/*
          The object, and the three words that say what it is.

          Labelled rather than left as ambient motion: it is a funnel losing
          people at every stage, which is the page's entire argument, and a
          visitor who does not read it as that is just watching dots.
        */}
        <div className="hidden sm:block lg:col-span-6 lg:col-start-7">
          <div className="relative aspect-[4/4.2] w-full max-w-[34rem] mx-auto lg:max-w-none">
            <FunnelObject className="absolute inset-0 size-full" />
          </div>
        </div>
      </div>

      {/*
        What it will not do, said before anybody starts.

        The category this sits in is full of tools that generate posts and call
        it distribution. Saying plainly what is refused is the fastest way to be
        useful to the person deciding whether to bother.
      */}
      <section className="mt-16 border-t pt-10">
        <p className="eyebrow">What it does differently</p>
        <ul className="mt-6 grid gap-x-12 gap-y-6 sm:grid-cols-2">
          {[
            [
              'It tells you the bottleneck first',
              'Often it is not traffic. If nothing is launched, or your audience is a category rather than a group, more outreach cannot help and it will say so.',
            ],
            [
              'Two channels, not ten',
              'Scored against your actual buyer and how fast a first conversation is plausible. A list of ten is how you do a bad job of nine.',
            ],
            [
              'Every day leaves evidence',
              'Twenty profile links, a public comment that is really there, a reply you can point at. Not "posted on social media".',
            ],
            [
              'It will tell you to stop marketing',
              'If people try it and never come back, that is not an acquisition problem, and sending more messages makes the leak bigger.',
            ],
          ].map(([title, body]) => (
            <li key={title}>
              <h3 className="display-lower text-[1.0625rem]">{title}</h3>
              <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                {body}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
