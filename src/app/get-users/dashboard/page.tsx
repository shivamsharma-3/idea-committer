import { ArrowRight } from 'lucide-react';
import { NotificationLink } from '@/components/notification-link';
import { CampaignNav } from '@/components/get-users/campaign-nav';
import { Button } from '@/components/ui/button';
import { estimate } from '@/lib/task-display';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CampaignStatus, ExperimentVerdict } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { diagnoseFunnel } from '@/lib/acquire/funnel';
import { resolveFunnel, awaitingReply } from '@/lib/acquire/prospects';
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
      tasks: {
        orderBy: { dayNumber: 'asc' },
        select: {
          dayNumber: true,
          status: true,
          title: true,
          deliverable: true,
          estimatedHours: true,
        },
      },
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

  const current = campaign.tasks.find((d) => d.status === 'UNLOCKED');
  const done = campaign.tasks.filter((d) => d.status === 'COMPLETED').length;
  const finished = done > 0 && done === campaign.tasks.length;
  const now = Date.now();
  const waiting = campaign.prospects.filter((row) => awaitingReply(row, now)).length;
  return (
    <Shell>
      <CampaignNav current="dashboard" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">Get users {channelLabel && ' / ' + channelLabel}</p>
        <div className="flex flex-wrap items-center gap-x-4">
          <NotificationLink user={user} />
          <Link className="link text-sm" href="/get-users?start=1&edit=1">Review business brief</Link>
          <Link className="link text-sm" href="/get-users?start=1">
            New campaign
          </Link>
        </div>
      </div>
      <h1 className="display mt-3 max-w-[42ch] text-4xl [overflow-wrap:anywhere] sm:text-5xl">
        {campaign.product}
      </h1>
      <p className="mt-3 max-w-[70ch] text-muted-foreground">{campaign.firstGoal}</p>
      <div className="mt-7 grid items-start gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div className="min-w-0 space-y-5">
          <section className="mesh rounded-2xl border border-primary/25 bg-card p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="eyebrow">
                {current
                  ? `Day ${current.dayNumber} of ${campaign.tasks.length} · ${estimate(current.estimatedHours)}`
                  : finished
                    ? 'Week complete'
                    : 'Your first week'}
              </p>
              <div className="flex gap-1" role="progressbar" aria-label="Outreach days completed" aria-valuemin={0} aria-valuemax={campaign.tasks.length || 7} aria-valuenow={done}>
                {campaign.tasks.map((d) => (
                  <span
                    key={d.dayNumber}
                    className={
                      'h-2 w-4 rounded-sm ' +
                      (d.status === 'COMPLETED'
                        ? 'bg-primary'
                        : d.status === 'UNLOCKED'
                          ? 'bg-amber-500'
                          : 'bg-primary/15')
                    }
                  />
                ))}
              </div>
            </div>
            <h2 className="display mt-6 text-3xl leading-tight [overflow-wrap:anywhere] sm:text-4xl">
              {current?.title ??
                (finished ? 'Seven days of outreach complete.' : 'Build your seven-day plan')}
            </h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              {current?.deliverable ??
                (finished
                  ? 'Review the numbers, then pick one change to test.'
                  : 'Get a daily task, a time estimate and a clear way to show what you did.')}
            </p>
            <Button asChild className="mt-6">
              <Link href={finished ? '/get-users/funnel' : '/get-users/plan'}>
                {finished
                  ? 'Review results'
                  : current
                    ? 'Open day ' + current.dayNumber
                    : 'Plan my week'}
                <ArrowRight data-arrow />
              </Link>
            </Button>
          </section>
          <section className="rounded-2xl border bg-card p-5 sm:p-7">
            <h2 className="display text-2xl">
              {waiting ? waiting + ' waiting for a reply' : 'Your next conversation'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {waiting
                ? 'These contacts have been waiting at least three days. Check the thread before following up.'
                : campaign.prospects.length
                  ? 'Save what you hear and update each person’s stage after you talk.'
                  : 'Use your campaign’s search phrases to find a person who has mentioned this problem.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-5 text-sm">
              <Link
                className="link"
                href={waiting ? '/get-users/people?view=waiting' : '/get-users/people'}
              >
                {waiting ? 'Review follow-ups' : 'Find and track people'}
              </Link>
              <Link className="link" href="/get-users/messaging">
                Write a draft
              </Link>
            </div>
          </section>
        </div>
        <section className="min-w-0 rounded-2xl border bg-card p-5 sm:p-7">
          <h2 className="display text-3xl">Your funnel</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {source === 'prospects' ? 'From your people list' : 'Manual counts'}
          </p>
          <ul className="my-5 space-y-3">
            {verdict.stages.map(({ key, label, value }) => (
              <li key={key} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
                <span>{label}</span>
                <span className="h-2 rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{
                      width: (funnel.found ? Math.min(100, (100 * value) / funnel.found) : 0) + '%',
                    }}
                  />
                </span>
                <span className="stat">{value}</span>
              </li>
            ))}
          </ul>
          <p className="border-t pt-4 text-sm leading-relaxed">{verdict.action}</p>
          <Link href="/get-users/funnel" className="link mt-4 inline-block text-sm">
            Review funnel
          </Link>
        </section>
      </div>
      {campaign.diagnosis && (
        <details className="mt-6 rounded-xl border p-5 text-sm">
          <summary className="cursor-pointer font-medium">Campaign diagnosis</summary>
          <p className="mt-3 leading-relaxed">{campaign.diagnosis}</p>
          {campaign.biggestRisk && (
            <p className="mt-2 text-muted-foreground">{campaign.biggestRisk}</p>
          )}
        </details>
      )}
      <div className="mt-9 border-t pt-7">
        <ExperimentPanel
          running={running ? serialise(running) : null}
          past={past.map(serialise)}
          suggestion={suggestion}
        />
      </div>
      <div className="mt-10 border-t pt-7">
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
  return (
    <div className="mx-auto w-full max-w-measure px-5 pt-6 pb-16 [overflow-wrap:anywhere]">
      {children}
    </div>
  );
}
