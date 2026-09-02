import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import type { Metrics } from '@/lib/admin';
import { cn } from '@/lib/utils';

function pct(value: number | null): string {
  if (value === null) return '—';
  return `${Math.round(value * 100)}%`;
}

function num(value: number): string {
  return value.toLocaleString();
}

/** One figure. No sparkline, no trend arrow, no colour-coding of good and bad. */
function Stat({
  label,
  value,
  note,
  wide,
}: {
  label: string;
  value: string;
  note?: string;
  wide?: boolean;
}) {
  return (
    <div className={cn('py-4', wide && 'sm:col-span-2')}>
      <dt className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">{label}</dt>
      <dd className="mt-1.5 stat text-[1.75rem] leading-none">{value}</dd>
      {note && <p className="mt-1.5 text-[0.8125rem] text-muted-foreground">{note}</p>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t pt-8">
      <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
        {title}
      </h2>
      <dl className="mt-2 grid grid-cols-2 gap-x-8 sm:grid-cols-4">{children}</dl>
    </section>
  );
}

export function MetricsView({ metrics }: { metrics: Metrics }) {
  const { northStar, funnel, engagement, quality, retention, smokeTest, intensity } = metrics;

  const verdictTone =
    smokeTest.decision.verdict === 'BUILD_L3'
      ? 'accent'
      : smokeTest.decision.verdict === 'DO_NOT_BUILD'
        ? 'outline'
        : 'neutral';

  return (
    <div className="space-y-10">
      {/* ---- North star ---------------------------------------------------- */}
      <section>
        <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          North star
        </h2>
        <p className="mt-3 stat text-[3rem] leading-none">
          {pct(northStar.completionRate)}
        </p>
        <p className="mt-2 text-[0.9375rem] text-muted-foreground">
          of launched sprints reached a completion state
          {northStar.sprintsLaunched > 0 && (
            <>
              {' '}
              ({num(northStar.sprintsFinished)} of {num(northStar.sprintsLaunched)})
            </>
          )}
          .
        </p>
        {northStar.sprintsLaunched > 0 && northStar.sprintsLaunched < 10 && (
          <p className="mt-2 text-[0.8125rem] text-muted-foreground/80">
            Too few sprints for this to mean anything yet. The kill criterion in PART 13 only
            applies after three cohorts.
          </p>
        )}

        {/*
          The number behind the number.

          Completion is a fact about the product; `shipped` is a fact about the
          world. A run of sprints that all complete and ship nothing is the
          failure mode that a completion rate alone cannot see, and it is the
          one that would matter most.
        */}
        <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 border-t pt-6 sm:grid-cols-3">
          <div>
            <dt className="text-[0.8125rem] text-muted-foreground">Left something real behind</dt>
            <dd className="stat mt-1 text-[1.5rem]">
              {num(northStar.shipped)}
              <span className="ml-2 text-[0.9375rem] text-muted-foreground">
                {pct(northStar.outcomeRate)} of completions
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-muted-foreground">Proof settled by a program</dt>
            <dd className="stat mt-1 text-[1.5rem]">{pct(northStar.verifiedShare)}</dd>
          </div>
        </dl>
      </section>

      {/* ---- The gate ------------------------------------------------------ */}
      <section className="border-t pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
            L3 gate
          </h2>
          <Badge tone={verdictTone}>{smokeTest.decision.verdict.replace(/_/g, ' ')}</Badge>
        </div>

        <p className="mt-3 display-lower text-[1.5rem]">
          {smokeTest.decision.headline}
        </p>
        <p className="mt-2 max-w-[38rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {smokeTest.decision.detail}
        </p>

        <dl className="mt-4 grid grid-cols-2 gap-x-8 sm:grid-cols-4">
          <Stat label="Yes" value={num(smokeTest.counts.YES)} />
          <Stat label="Maybe" value={num(smokeTest.counts.MAYBE)} />
          <Stat label="No" value={num(smokeTest.counts.NO)} />
          <Stat
            label="Correlation"
            value={smokeTest.correlation === null ? '—' : smokeTest.correlation.toFixed(2)}
            note="Yes vs. task completion"
          />
        </dl>
      </section>

      {/* ---- Funnel -------------------------------------------------------- */}
      <Group title="Funnel">
        <Stat label="Ideas scored" value={num(funnel.ideasScored)} />
        <Stat label="L1 to L2" value={pct(funnel.l1ToL2)} note={`${num(funnel.scoresConverted)} converted`} />
        <Stat label="Accounts" value={num(funnel.usersTotal)} />
        <Stat
          label="Setup finished"
          value={pct(funnel.setupCompletion)}
          note={`${num(funnel.sprintsCreated)} started the wizard`}
        />
      </Group>

      {/* ---- Engagement ---------------------------------------------------- */}
      <Group title="Engagement">
        <Stat label="Task completion" value={pct(engagement.completionRate)} />
        <Stat
          label="Tasks done"
          value={num(engagement.tasksCompleted)}
          note={`${num(engagement.tasksMissed)} missed`}
        />
        <Stat label="Quit" value={num(engagement.sprintsQuit)} note="chose to stop" />
        <Stat
          label="Failed"
          value={num(engagement.sprintsFailed)}
          note={`${num(engagement.sprintsIncomplete)} ran out of time`}
        />
      </Group>

      {/* ---- Quality and safety -------------------------------------------- */}
      <Group title="Quality and safety">
        <Stat
          label="Proof approval"
          value={pct(quality.approvalRate)}
          note={`${num(quality.proofApproved)} approved · ${num(quality.proofRejected)} rejected`}
        />
        <Stat label="Awaiting review" value={num(quality.flaggedPending)} />
        <Stat label="Open safety cases" value={num(quality.safetyOpen)} />
        <Stat label="Repeat sprinters" value={num(retention.repeatSprinters)} />
      </Group>

      {/* ---- Choices ------------------------------------------------------- */}
      <Group title="Privacy level chosen">
        <Stat label="Private" value={num(intensity.PRIVATE)} />
        <Stat label="Cohort" value={num(intensity.COHORT)} />
        <Stat label="Public" value={num(intensity.PUBLIC)} />
        <Stat label="Active in 90d" value={num(retention.activeLast90Days)} />
      </Group>

      <p className="text-[0.75rem] text-muted-foreground/70">
        Generated {metrics.generatedAt.toISOString()}. No comparison between individual users is
        computed anywhere in this view, by design.
      </p>
    </div>
  );
}
