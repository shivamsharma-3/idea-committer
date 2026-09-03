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
  const { acquisition, northStar, funnel, engagement, quality, retention, smokeTest, intensity } =
    metrics;

  const verdictTone =
    smokeTest.decision.verdict === 'BUILD_L3'
      ? 'accent'
      : smokeTest.decision.verdict === 'DO_NOT_BUILD'
        ? 'outline'
        : 'neutral';

  return (
    <div className="space-y-10">
      {/*
        ---- Acquisition ----------------------------------------------------

        Two independent counts of the same funnel rather than one traced path.
        The view counter carries no identifier, so it cannot be joined to the
        conversion numbers below it - which is the deliberate trade, and the
        reason this says "views" rather than "visitors". Without an identifier
        there is no way to tell one person reading four pages from four people
        reading one, and calling it visitors would be inventing a number.
      */}
      <section>
        <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          Traffic
        </h2>
        <dl className="mt-2 grid grid-cols-2 gap-x-8 sm:grid-cols-4">
          <Stat label="Views, 7 days" value={num(acquisition.views7)} />
          <Stat label="Views, 30 days" value={num(acquisition.views30)} />
          <Stat
            label="Scored an idea"
            value={num(acquisition.scored)}
            note={`${pct(acquisition.viewToScore)} of 30-day views`}
          />
          <Stat
            label="Signed up"
            value={num(acquisition.registered)}
            note={`${pct(acquisition.scoreToSignup)} of those who scored`}
          />
        </dl>

        {(acquisition.topSources.length > 0 || acquisition.topPages.length > 0) && (
          <div className="mt-4 grid gap-8 border-t pt-5 sm:grid-cols-2">
            <div>
              <p className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">
                Where they came from
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {acquisition.topSources.map((row) => (
                  <li
                    key={row.name}
                    className="flex items-baseline justify-between gap-4 text-[0.875rem]"
                  >
                    <span className="truncate">{row.name}</span>
                    <span className="stat shrink-0 tabular-nums text-muted-foreground">
                      {num(row.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">
                Most viewed
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {acquisition.topPages.map((row) => (
                  <li
                    key={row.name}
                    className="flex items-baseline justify-between gap-4 text-[0.875rem]"
                  >
                    <span className="truncate font-mono text-[0.8125rem]">{row.name}</span>
                    <span className="stat shrink-0 tabular-nums text-muted-foreground">
                      {num(row.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <p className="mt-4 max-w-[62ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
          Page views, not unique visitors. Nothing identifying is recorded, so one person
          reading four pages and four people reading one look the same here.
        </p>
      </section>

      {/* ---- North star ---------------------------------------------------- */}
      <section>
        <h2 className="text-[0.8125rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          North star
        </h2>
        <p className="mt-3 stat text-[3rem] leading-none">
          {pct(northStar.completionRate)}
        </p>
        {/*
          "were completed", not "reached a completion state". The set behind
          this number is [COMPLETED] alone - quitting, failing and running out
          are each their own outcome and none of them count here. The looser
          phrasing was the label on a stricter number, which is the direction
          that flatters.
        */}
        <p className="mt-2 text-[0.9375rem] text-muted-foreground">
          of launched sprints were completed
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
