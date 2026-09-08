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
 * Action-first dashboard.
 *
 * The job of this page, in priority order:
 *   1. Tell the user what to do today (task card, always above-fold)
 *   2. Show where they are in the week (funnel chain)
 *   3. Show the numbers — but only when they mean something (non-zero funnel)
 *   4. Experiment panel — only when there is something to read
 *
 * The bottleneck diagnosis is demoted to a secondary read because it belongs
 * on the readout page. Here it confirms context; it does not lead.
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

  // The current task is the first non-completed one. If everything is done,
  // still show the last task so the user has context.
  const currentTask =
    campaign.tasks.find((t) => t.status !== 'COMPLETED') ??
    campaign.tasks[campaign.tasks.length - 1] ??
    null;

  const completedCount = campaign.tasks.filter((t) => t.status === 'COMPLETED').length;
  const totalTasks = campaign.tasks.length;

  // Funnel has meaningful data once at least one person has been found.
  const funnelHasData = funnel.found > 0;

  // Experiments section is only worth showing if there is something running or
  // something that has been closed. A blank suggestion panel reads as noise.
  const experimentsHaveData = running !== null || past.length > 0;

  return (
    <Shell>
      {/* ---- Page header -------------------------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="eyebrow">This week</p>
        <div className="flex items-center gap-4">
          {totalTasks > 0 && (
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">
              {completedCount}/{totalTasks} days done
            </span>
          )}
          <Link
            href="/get-users?start=1"
            className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          >
            New campaign →
          </Link>
        </div>
      </div>

      {/* ---- Task card — always first, always action-first ----------------- */}
      {currentTask ? (
        <>
          <h1 className="display mt-6 max-w-[28ch] text-balance text-[clamp(1.75rem,5vw,2.5rem)] leading-tight">
            {currentTask.title}
          </h1>

          <p className="mt-3 max-w-[58ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
            {currentTask.description}
          </p>

          {/* Target + proof — the two things that define "done" */}
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card/60 px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
              Day {currentTask.dayNumber}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card/60 px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
              {currentTask.estimatedHours}h estimated
            </span>
          </div>

          {/* Deliverable — one sentence on what done looks like */}
          <div className="mt-5 max-w-[62ch] border-l-2 border-primary bg-primary/[0.04] px-5 py-4">
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-primary">
              Done when
            </p>
            <p className="mt-1 text-[1.0rem] leading-relaxed text-foreground">
              {currentTask.deliverable}
            </p>
          </div>

          {/* Primary CTA */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href="/get-users/plan"
              className="inline-flex items-center rounded-lg bg-foreground px-5 py-2.5 font-mono text-[0.6875rem] font-medium uppercase tracking-wider text-background transition-opacity hover:opacity-90"
            >
              Open Day {currentTask.dayNumber} Task →
            </Link>
            <Link href="/get-users/messaging" className="link text-[0.8125rem]">
              Outreach messages
            </Link>
          </div>
        </>
      ) : (
        /* No plan yet — send them to the plan page to generate one */
        <>
          <h1 className="display mt-6 max-w-[22ch] text-balance text-[clamp(1.75rem,5vw,2.5rem)] leading-tight">
            {verdict.headline}
          </h1>
          <p className="mt-4 max-w-[58ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
            {verdict.detail}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/get-users/plan"
              className="inline-flex items-center rounded-lg bg-foreground px-5 py-2.5 font-mono text-[0.6875rem] font-medium uppercase tracking-wider text-background transition-opacity hover:opacity-90"
            >
              Build this week&apos;s plan →
            </Link>
          </div>
        </>
      )}

      {/* ---- This week's goal chain --------------------------------------- */}
      {totalTasks > 0 && (
        <section className="mt-10 border-t pt-6">
          <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            This week&apos;s goal
          </p>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-foreground">
            {verdict.action}
          </p>
          <Link href="/get-users/plan" className="link mt-3 inline-block text-[0.8125rem]">
            View 7-day schedule
          </Link>
        </section>
      )}

      {/* ---- The funnel — only when there is real data -------------------- */}
      {funnelHasData && (
        <section className="mt-10 border-t pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <div>
              <p className="eyebrow">The funnel</p>
              <p className="mt-1 text-[0.875rem] text-muted-foreground">
                Where people drop out between finding them and paying.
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
      )}

      {/* ---- Experiments — only when there is something to read ----------- */}
      {experimentsHaveData && (
        <div className="mt-12 border-t pt-8">
          <ExperimentPanel
            running={running ? serialise(running) : null}
            past={past.map(serialise)}
            suggestion={suggestion}
          />
        </div>
      )}

      {/* ---- Playbook reference — always available ------------------------ */}
      <div className="mt-12 border-t pt-8">
        <PlaybookPanel primary={primary && PLAYBOOKS[primary] ? primary : null} />
      </div>

      {/* ---- If funnel is empty, show a quiet nudge to start tracking ----- */}
      {!funnelHasData && (
        <p className="mt-8 text-[0.8125rem] text-muted-foreground">
          Once you&apos;ve found your first contacts, the funnel will appear here.{' '}
          <Link href="/get-users/people" className="link">
            Track people by name
          </Link>{' '}
          or{' '}
          <Link href="/get-users/funnel" className="link">
            type your numbers
          </Link>
          .
        </p>
      )}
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
