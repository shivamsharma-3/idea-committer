import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import type { Metrics } from '@/lib/admin';
import { Trend } from './trend';
import { EventLog } from './event-log';
import { VisitorAnalyticsView } from './visitor-analytics';
import { RANGE_LABEL } from '@/lib/range';
import { cn } from '@/lib/utils';
import { LayoutDashboard, Users, Activity } from 'lucide-react';

function pct(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(Number(value))) return '-';
  return `${Math.round(Number(value) * 100)}%`;
}

function num(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(Number(value))) return '0';
  return Number(value).toLocaleString();
}

/**
 * One reading.
 *
 * Still no trend arrow and still no red-for-bad. A dashboard read by the
 * person who caused the numbers does not need to be told which way is good,
 * and colouring a figure by its direction is how you stop reading the figure.
 * Colour here is reserved for genuine status, where it means a state rather
 * than a mood.
 */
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
    <div
      className={cn(
        'relative py-4 pl-4 first:pl-0',
        // A hairline between readings rather than around them. Boxing every
        // figure turns an instrument panel into a tray of cards.
        'before:absolute before:inset-y-3 before:left-0 before:w-px before:bg-border/70 first:before:hidden',
        wide && 'sm:col-span-2',
      )}
    >
      <dt className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </dt>
      <dd className="stat mt-2 text-[1.75rem] leading-none tabular-nums">{value}</dd>
      {note && <p className="mt-1.5 text-[0.8125rem] leading-snug text-muted-foreground">{note}</p>}
    </div>
  );
}

/**
 * A panel of readings.
 *
 * Deliberately not numbered. Numbered section markers are only honest when the
 * content is a sequence, and these are four independent groups of figures -
 * an index would be decoration pretending to be structure.
 */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="surface p-5 sm:p-6">
      <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
        <span aria-hidden className="h-3 w-px bg-primary" />
        {title}
      </h2>
      <dl className="mt-1 grid grid-cols-2 gap-y-2 sm:grid-cols-4">{children}</dl>
    </section>
  );
}

export function MetricsView({ metrics }: { metrics: Metrics }) {
  const [activeTab, setActiveTab] = React.useState<'overview' | 'visitors' | 'events'>('overview');

  const {
    range,
    acquisition,
    series,
    events,
    visitors,
    northStar,
    funnel,
    engagement,
    quality,
    retention,
    smokeTest,
    intensity,
  } = metrics || {};

  const verdictTone =
    smokeTest?.decision?.verdict === 'BUILD_L3'
      ? 'accent'
      : smokeTest?.decision?.verdict === 'DO_NOT_BUILD'
        ? 'outline'
        : 'neutral';

  const liveVisitorsCount = visitors?.liveVisitors ?? 0;
  const totalEventsCount = events?.total ?? 0;

  return (
    <div className="space-y-6">
      {/* Navigation Tabs Bar */}
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2 font-mono text-[0.75rem] font-medium transition-all',
            activeTab === 'overview'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <LayoutDashboard className="h-4 w-4" />
          Overview & Funnel
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('visitors')}
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2 font-mono text-[0.75rem] font-medium transition-all relative',
            activeTab === 'visitors'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Users className="h-4 w-4" />
          Visitor Analytics
          {liveVisitorsCount > 0 && (
            <span className="ml-1 inline-flex items-center rounded-full bg-emerald-500 px-1.5 py-0.5 font-mono text-[0.625rem] text-white">
              {liveVisitorsCount} Live
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={cn(
            'flex items-center gap-2 rounded-lg px-4 py-2 font-mono text-[0.75rem] font-medium transition-all',
            activeTab === 'events'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Activity className="h-4 w-4" />
          Event Stream
          <span className="ml-1 rounded bg-muted-foreground/20 px-1.5 py-0.5 font-mono text-[0.625rem]">
            {totalEventsCount}
          </span>
        </button>
      </div>

      {/* VISITOR ANALYTICS TAB */}
      {activeTab === 'visitors' && (
        <VisitorAnalyticsView visitors={visitors} />
      )}

      {/* EVENT STREAM TAB */}
      {activeTab === 'events' && (
        <section className="surface p-5 sm:p-6">
          <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground font-semibold">
            <span aria-hidden className="h-3 w-px bg-primary" />
            Live System Event Log
          </h2>
          <EventLog total={events.total} byName={events.byName} stream={events.stream} />
        </section>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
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
        <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
          <span aria-hidden className="h-3 w-px bg-primary" />
          {RANGE_LABEL[range as keyof typeof RANGE_LABEL] ?? range}
        </h2>

        {/*
          Four charts rather than one with four lines. Views run in the
          hundreds and signups in single digits; on a shared axis the small
          series flattens into the baseline, and a second y-axis would let the
          reader draw a conclusion from wherever the lines happen to cross.
          Separate scales, separate plots, one hue - the titles carry identity,
          so colour does not have to.
        */}
        {/*
          Every figure in this panel is a FLOW - what happened inside the
          window. The stocks (total accounts, the completion rate, open safety
          cases) live in the panels below and are labelled all time, because
          filtering a stock by a date range produces a number that looks like
          the metric and is not.
        */}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Trend
            label="Page views"
            series={series.views}
            total={acquisition.views}
            range={range}
            grain={series.grain}
          />
          <Trend
            label="Signed up"
            series={series.signups}
            total={acquisition.newUsers}
            range={range}
            grain={series.grain}
          />
          <Trend
            label="Sprints started"
            series={series.sprints}
            total={acquisition.newSprints}
            range={range}
            grain={series.grain}
          />
          <Trend
            label="Deliverables proved"
            series={series.deliverables}
            total={series.deliverables.reduce((sum: number, d: { value: number }) => sum + d.value, 0)}
            range={range}
            grain={series.grain}
          />
          <Trend
            label="All activity"
            series={series.events}
            total={events.total}
            range={range}
            grain={series.grain}
          />
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-y-2 sm:grid-cols-4">
          <Stat
            label="Scored an idea"
            value={num(acquisition.scored)}
            note={`${pct(acquisition.viewToScore)} of views`}
          />
          <Stat
            label="Score to signup"
            value={pct(acquisition.scoreToSignup)}
            note={`${num(acquisition.newUsers)} new accounts`}
          />
          <Stat
            label="Signup to launch"
            value={pct(acquisition.signupToLaunch)}
            note={`${num(acquisition.newSprints)} launched`}
          />
          <Stat
            label="Accounts, all time"
            value={num(acquisition.registered)}
            note={`${num(acquisition.launched)} sprints ever launched`}
          />
        </dl>

        {(acquisition.topSources.length > 0 || acquisition.topPages.length > 0) && (
          <div className="mt-4 grid gap-8 border-t pt-5 sm:grid-cols-2">
            <div>
              <p className="text-[0.75rem] uppercase tracking-[0.07em] text-muted-foreground">
                Where they came from
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {acquisition.topSources.map((row: { name: string; count: number }) => (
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
                {acquisition.topPages.map((row: { name: string; count: number }) => (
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

      {/* ---- Everything that happened -------------------------------------- */}
      <section className="surface p-5 sm:p-6">
        <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
          <span aria-hidden className="h-3 w-px bg-primary" />
          Event log
        </h2>
        <EventLog total={events.total} byName={events.byName} stream={events.stream} />
      </section>

      {/* ---- North star ---------------------------------------------------- */}
      <section className="surface relative overflow-hidden p-5 sm:p-6">
        {/*
          The one number the page leads with, so it gets the hero treatment the
          rest of the panel does not: a figure large enough to read across a
          room, and nothing beside it competing for the same glance.
        */}
        <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
          <span aria-hidden className="h-3 w-px bg-primary" />
          North star
        </h2>
        {/*
          A rate with no denominator is not a number, and rendering it as one
          put a four-inch em-dash at the top of the page - the first thing the
          eye lands on, saying nothing. Before any sprint has finished, the
          honest hero is the sentence, not the placeholder.
        */}
        {northStar.completionRate === null ? (
          <p className="display-lower mt-3 text-[clamp(1.75rem,4vw,2.5rem)] leading-tight">
            No sprint has finished yet.
          </p>
        ) : (
          <p className="stat mt-3 text-[clamp(3rem,9vw,4.5rem)] leading-none tabular-nums">
            {pct(northStar.completionRate)}
          </p>
        )}
        {/*
          "were completed", not "reached a completion state". The set behind
          this number is [COMPLETED] alone - quitting, failing and running out
          are each their own outcome and none of them count here. The looser
          phrasing was the label on a stricter number, which is the direction
          that flatters.
        */}
        <p className="mt-2 text-[0.9375rem] text-muted-foreground">
          {northStar.completionRate === null
            ? `${num(northStar.sprintsLaunched)} launched. This fills in the first time one is completed.`
            : null}
          {northStar.completionRate !== null && (
            <>
              of launched sprints were completed ({num(northStar.sprintsFinished)} of{' '}
              {num(northStar.sprintsLaunched)}).
            </>
          )}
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
            <dd className="stat mt-1 text-[1.5rem] tabular-nums">
              {num(northStar.shipped)}
              {/* "0 — of completions" read as a broken string. With nothing
                  completed there is no share to quote, so nothing is quoted. */}
              {northStar.outcomeRate !== null && (
                <span className="ml-2 text-[0.9375rem] text-muted-foreground">
                  {pct(northStar.outcomeRate)} of completions
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-muted-foreground">Proof settled by a program</dt>
            <dd className="stat mt-1 text-[1.5rem]">{pct(northStar.verifiedShare)}</dd>
          </div>
        </dl>
      </section>

      {/* ---- The gate ------------------------------------------------------ */}
      <section className="surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-muted-foreground">
            <span aria-hidden className="h-3 w-px bg-primary" />
            L3 gate
          </h2>
          <Badge tone={verdictTone}>{(smokeTest?.decision?.verdict ?? 'NOT_ENOUGH_DATA').replace(/_/g, ' ')}</Badge>
        </div>

        <p className="mt-3 display-lower text-[1.5rem]">
          {smokeTest?.decision?.headline ?? ''}
        </p>
        <p className="mt-2 max-w-[38rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {smokeTest?.decision?.detail ?? ''}
        </p>

        <dl className="mt-4 grid grid-cols-2 gap-x-8 sm:grid-cols-4">
          <Stat label="Yes" value={num(smokeTest?.counts?.YES)} />
          <Stat label="Maybe" value={num(smokeTest?.counts?.MAYBE)} />
          <Stat label="No" value={num(smokeTest?.counts?.NO)} />
          <Stat
            label="Correlation"
            value={typeof smokeTest?.correlation === 'number' ? smokeTest.correlation.toFixed(2) : '-'}
            note="Yes vs. task completion"
          />
        </dl>
      </section>

      {/* ---- Funnel -------------------------------------------------------- */}
      <Group title="Funnel · all time">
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
      <Group title="Engagement · all time">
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
      <Group title="Quality and safety · all time">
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
        Generated {String(metrics.generatedAt)}. No comparison between individual users is
        computed anywhere in this view, by design.
      </p>
        </div>
      )}
    </div>
  );
}
