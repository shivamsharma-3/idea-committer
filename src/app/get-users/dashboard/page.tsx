import type { Metadata } from 'next';
import Link from 'next/link';
import { CampaignStatus, ExperimentVerdict } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { diagnoseFunnel } from '@/lib/acquire/funnel';
import { resolveFunnel } from '@/lib/acquire/prospects';
import { suggestExperiment } from '@/lib/acquire/experiments';
import { PLAYBOOKS } from '@/lib/acquire/playbooks';
import type { ChannelId } from '@/lib/acquire/channels';
import { ExperimentPanel } from '@/components/get-users/experiment-panel';
import { PlaybookPanel } from '@/components/get-users/playbook-panel';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'This week',
  robots: { index: false, follow: false },
};

/**
 * The weekly read: where you are stuck, and the one thing to change about it.
 *
 * The order is the argument, and it is the same order the readout uses. The
 * bottleneck comes first because it decides whether any of the rest is worth
 * doing - somebody whose users arrive and leave should be reading "stop
 * marketing" before they read a Reddit playbook, not after it.
 */
export default async function CampaignDashboardPage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Shell>
        <p className="eyebrow">This week</p>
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
    include: {
      prospects: { select: { stage: true, contactedAt: true, repliedAt: true } },
      experiments: { orderBy: { startedAt: 'desc' } },
      tasks: { orderBy: { dayNumber: 'asc' } },
    },
  });

  if (!campaign) {
    return (
      <Shell>
        <p className="eyebrow">This week</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          Nothing to read yet.
        </h1>
        <p className="mt-4 max-w-[50ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          The weekly read is built from your funnel and your channel, so it starts with the seven
          questions rather than with a template.
        </p>
        <Link href="/get-users?start=1" className="link mt-6 inline-block text-[0.9375rem]">
          Answer them
        </Link>
      </Shell>
    );
  }

  const typed = {
    found: campaign.found,
    contacted: campaign.contacted,
    replied: campaign.replied,
    conversations: campaign.conversations,
    trials: campaign.trials,
    active: campaign.active,
    paying: campaign.paying,
  };

  const { funnel, source } = resolveFunnel(typed, campaign.prospects);
  const verdict = diagnoseFunnel(funnel);

  const primary = (campaign.primaryChannel ?? null) as ChannelId | null;
  const channelLabel = primary && PLAYBOOKS[primary] ? labelOf(primary) : null;
  const suggestion = suggestExperiment(verdict.bottleneck, funnel, channelLabel);

  const running = campaign.experiments.find((x) => x.verdict === ExperimentVerdict.RUNNING) ?? null;
  const past = campaign.experiments.filter((x) => x.verdict !== ExperimentVerdict.RUNNING);

  const serialise = (x: (typeof campaign.experiments)[number]) => ({
    id: x.id,
    hypothesis: x.hypothesis,
    metric: x.metric,
    target: x.target,
    actual: x.actual,
    verdict: x.verdict,
    nextChange: x.nextChange,
    endsAt: x.endsAt?.toISOString() ?? null,
    closedAt: x.closedAt?.toISOString() ?? null,
  });

  const currentTask =
    campaign.tasks.find((t) => t.status !== 'COMPLETED') ??
    campaign.tasks[0] ??
    null;

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="eyebrow">This week</p>
        <div className="flex items-center gap-4">
          <Link
            href="/get-users/plan"
            className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          >
            7-Day Plan →
          </Link>
          <Link
            href="/get-users?start=1"
            className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          >
            Start new campaign →
          </Link>
        </div>
      </div>
      <h1 className="display mt-5 max-w-[22ch] text-balance text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
        {verdict.headline}
      </h1>
      <p className="mt-5 max-w-[62ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
        {verdict.detail}
      </p>

      {/* ---- Clear, actionable next move ---------------------------------- */}
      <div className="mt-6 max-w-[62ch] border-l-2 border-primary bg-primary/[0.04] px-5 py-4">
        <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-primary">
          {currentTask ? `Do this next · Day ${currentTask.dayNumber}` : 'Do this next'}
        </p>
        <p className="mt-1 text-[1.0625rem] font-medium text-foreground">
          {currentTask ? currentTask.title : verdict.action}
        </p>
        {currentTask ? (
          <p className="mt-1 text-[0.875rem] text-muted-foreground leading-relaxed">
            {currentTask.deliverable}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link
            href={currentTask ? '/get-users/plan' : '/get-users/people'}
            className="inline-flex items-center rounded-lg bg-foreground px-4 py-2 font-mono text-[0.6875rem] font-medium uppercase tracking-wider text-background transition-opacity hover:opacity-90"
          >
            {currentTask ? `Open Day ${currentTask.dayNumber} task →` : 'Start finding prospects →'}
          </Link>
          <Link href="/get-users/plan" className="link text-[0.8125rem]">
            View 7-day schedule
          </Link>
        </div>
      </div>

      {/* ---- The numbers behind it ---------------------------------------- */}
      <section className="mt-10 border-t pt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div>
            <p className="eyebrow">The funnel</p>
            <p className="mt-1 text-[0.875rem] text-muted-foreground">
              Where people currently drop out between finding them and paying.
            </p>
          </div>
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
            {source === 'prospects'
              ? `${campaign.prospects.length} people on your list`
              : 'From the numbers you typed'}
          </p>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {(
            [
              ['Found', funnel.found],
              ['Contacted', funnel.contacted],
              ['Replied', funnel.replied],
              ['Conversation', funnel.conversations],
              ['Demo booked', funnel.trials],
              ['Tried it', funnel.active],
              ['Paying', funnel.paying],
            ] as const
          ).map(([label, value]) => (
            <div
              key={label}
              className="rounded-lg border border-border/70 bg-card/50 px-3.5 py-3 transition-colors hover:border-border hover:bg-card"
            >
              <dt className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
                {label}
              </dt>
              <dd className="stat mt-1 text-[1.5rem] font-semibold tabular-nums text-foreground">
                {value.toLocaleString('en-US')}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-5 text-[0.875rem]">
          <Link href="/get-users/people" className="link">
            {source === 'prospects' ? 'Manage the list' : 'Track people by name instead'}
          </Link>
          <span className="mx-3 text-muted-foreground">·</span>
          <Link href="/get-users/funnel" className="link">
            Type the numbers
          </Link>
        </p>
      </section>

      <div className="mt-12 border-t pt-8">
        <ExperimentPanel
          running={running ? serialise(running) : null}
          past={past.map(serialise)}
          suggestion={suggestion}
        />
      </div>

      <div className="mt-12 border-t pt-8">
        <PlaybookPanel primary={primary && PLAYBOOKS[primary] ? primary : null} />
      </div>
    </Shell>
  );
}

function labelOf(channel: ChannelId): string {
  const NAMES: Record<ChannelId, string> = {
    reddit: 'Reddit',
    linkedin: 'LinkedIn',
    communities: 'niche communities',
    cold_email: 'cold email',
    product_hunt: 'Product Hunt',
    x: 'X',
    seo: 'search',
    youtube: 'YouTube',
    partners: 'partnerships',
  };
  return NAMES[channel];
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-measure px-6 py-14 sm:py-20">{children}</div>;
}
