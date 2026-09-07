'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import type { Metrics, PersonRow } from '@/lib/admin';
import { Trend } from './trend';
import { EventLog } from './event-log';
import { VisitorAnalyticsView } from './visitor-analytics';
import { PeopleView } from './people-view';
import { ModerationQueue, type QueueItem } from './moderation-queue';
import { RANGE_LABEL } from '@/lib/range';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Users,
  Activity,
  TrendingUp,
  Target,
  ShieldCheck,
  ShieldAlert,
  BarChart3,
  ArrowRight,
  UserCheck,
} from 'lucide-react';

/* ─── helpers ─────────────────────────────────────────────────────────────── */

function pct(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(Number(value))) return '–';
  return `${Math.round(Number(value) * 100)}%`;
}

function num(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(Number(value))) return '0';
  return Number(value).toLocaleString();
}

function ago(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return `${Math.max(1, seconds)}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

/* ─── KPI card ─────────────────────────────────────────────────────────────── */

function KPI({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: 'emerald' | 'blue' | 'violet' | 'amber';
}) {
  const dot: Record<string, string> = {
    emerald: 'bg-emerald-500',
    blue: 'bg-blue-500',
    violet: 'bg-violet-500',
    amber: 'bg-amber-500',
  };
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 sm:p-5 transition-colors hover:border-border/80">
      <div className="flex items-center gap-1.5 sm:gap-2">
        {accent && <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', dot[accent])} />}
        <span className="truncate text-[0.625rem] sm:text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="stat text-[1.5rem] leading-none tabular-nums sm:text-[2rem] font-bold mt-0.5">{value}</p>
      {sub && <p className="truncate text-[0.6875rem] sm:text-[0.75rem] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

/* ─── stat row item ────────────────────────────────────────────────────────── */

function StatRow({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 border-b border-border/40 last:border-0">
      <span className="text-[0.8125rem] sm:text-[0.875rem] text-muted-foreground">{label}</span>
      <div className="text-right shrink-0">
        <span className="stat font-mono text-[0.8125rem] sm:text-[0.875rem] font-semibold tabular-nums text-foreground">{value}</span>
        {note && <span className="ml-2 text-[0.6875rem] sm:text-[0.75rem] text-muted-foreground">{note}</span>}
      </div>
    </div>
  );
}

/* ─── section card ─────────────────────────────────────────────────────────── */

function Card({
  title,
  icon: Icon,
  action,
  children,
  className,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-xl border border-border bg-card overflow-hidden', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 sm:px-5 py-3 sm:py-3.5 bg-muted/10">
        <div className="flex items-center gap-2 min-w-0">
          {Icon && <Icon className="h-4 w-4 text-muted-foreground shrink-0" />}
          <h2 className="truncate text-[0.8125rem] font-semibold text-foreground">{title}</h2>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

/* ─── tab button ───────────────────────────────────────────────────────────── */

function Tab({
  active,
  onClick,
  icon: Icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  badge?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex shrink-0 items-center gap-1.5 sm:gap-2 rounded-lg px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[0.75rem] sm:text-[0.8125rem] font-medium transition-all',
        active
          ? 'bg-foreground text-background shadow-sm'
          : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
      )}
    >
      <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
      <span>{label}</span>
      {badge}
    </button>
  );
}

/* ─── main component ───────────────────────────────────────────────────────── */

export function MetricsView({
  metrics,
  people = [],
  queue = [],
}: {
  metrics: Metrics;
  people?: PersonRow[];
  queue?: QueueItem[];
}) {
  const [activeTab, setActiveTab] = React.useState<'overview' | 'visitors' | 'events' | 'people' | 'queue'>('overview');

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
  const rangeLabel = RANGE_LABEL[range as keyof typeof RANGE_LABEL] ?? range;

  return (
    <div className="space-y-4">
      {/* ── Tab Navigation Bar ────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/40 p-1 scrollbar-none">
        <Tab
          active={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          icon={LayoutDashboard}
          label="Overview"
        />
        <Tab
          active={activeTab === 'visitors'}
          onClick={() => setActiveTab('visitors')}
          icon={Users}
          label="Visitors"
          badge={
            liveVisitorsCount > 0 ? (
              <span className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[0.5625rem] text-white font-semibold">
                {liveVisitorsCount}
              </span>
            ) : undefined
          }
        />
        <Tab
          active={activeTab === 'events'}
          onClick={() => setActiveTab('events')}
          icon={Activity}
          label="Events"
          badge={
            totalEventsCount > 0 ? (
              <span className="rounded bg-muted-foreground/20 px-1.5 py-0.2 font-mono text-[0.625rem]">
                {totalEventsCount.toLocaleString()}
              </span>
            ) : undefined
          }
        />
        <Tab
          active={activeTab === 'people'}
          onClick={() => setActiveTab('people')}
          icon={UserCheck}
          label="People"
          badge={
            people.length > 0 ? (
              <span className="rounded bg-muted-foreground/20 px-1.5 py-0.2 font-mono text-[0.625rem]">
                {people.length}
              </span>
            ) : undefined
          }
        />
        <Tab
          active={activeTab === 'queue'}
          onClick={() => setActiveTab('queue')}
          icon={ShieldAlert}
          label="Queue"
          badge={
            queue.length > 0 ? (
              <span className="rounded bg-rose-500/20 text-rose-500 px-1.5 py-0.2 font-mono text-[0.625rem] font-bold">
                {queue.length}
              </span>
            ) : undefined
          }
        />
      </div>

      {/* ══ 1. VISITOR ANALYTICS TAB ════════════════════════════════════════ */}
      {activeTab === 'visitors' && <VisitorAnalyticsView visitors={visitors} />}

      {/* ══ 2. EVENT STREAM TAB ═════════════════════════════════════════════ */}
      {activeTab === 'events' && (
        <Card
          title="Event Stream & Logs"
          icon={Activity}
          action={
            <span className="font-mono text-[0.6875rem] text-muted-foreground">
              {totalEventsCount.toLocaleString()} events recorded
            </span>
          }
        >
          <EventLog total={events.total} byName={events.byName} stream={events.stream} />
        </Card>
      )}

      {/* ══ 3. PEOPLE DIRECTORY TAB ═════════════════════════════════════════ */}
      {activeTab === 'people' && (
        <Card
          title="Registered Users & Sprints"
          icon={UserCheck}
          action={
            <span className="font-mono text-[0.6875rem] text-muted-foreground">
              {people.length} sign-ups total
            </span>
          }
        >
          <PeopleView people={people} />
        </Card>
      )}

      {/* ══ 4. REVIEW QUEUE TAB ═════════════════════════════════════════════ */}
      {activeTab === 'queue' && (
        <Card
          title="Moderation & Safety Review Queue"
          icon={ShieldAlert}
          action={
            queue.length > 0 ? (
              <span className="rounded bg-rose-500/15 px-2 py-0.5 font-mono text-[0.6875rem] font-medium text-rose-500">
                {queue.length} pending review
              </span>
            ) : (
              <span className="font-mono text-[0.6875rem] text-muted-foreground">Queue clear</span>
            )
          }
        >
          <ModerationQueue items={queue} />
        </Card>
      )}

      {/* ══ 5. OVERVIEW TAB ═════════════════════════════════════════════════ */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* ── KPI Strip ──────────────────────────────────────────────────── */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-4">
            <KPI
              label="Page views"
              value={num(acquisition?.views)}
              sub={`${rangeLabel}`}
              accent="blue"
            />
            <KPI
              label="Signed up"
              value={num(acquisition?.newUsers)}
              sub={`${pct(acquisition?.scoreToSignup)} of scorers`}
              accent="emerald"
            />
            <KPI
              label="Sprints launched"
              value={num(acquisition?.newSprints)}
              sub={`${pct(acquisition?.signupToLaunch)} of signups`}
              accent="violet"
            />
            <KPI
              label="All events"
              value={num(events?.total)}
              sub={`${rangeLabel}`}
              accent="amber"
            />
          </div>

          {/* ── Trend Charts ───────────────────────────────────────────────── */}
          <Card title="Activity trends" icon={TrendingUp}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              <Trend label="Page views" series={series.views} total={acquisition.views} range={range} grain={series.grain} />
              <Trend label="Signed up" series={series.signups} total={acquisition.newUsers} range={range} grain={series.grain} />
              <Trend label="Sprints" series={series.sprints} total={acquisition.newSprints} range={range} grain={series.grain} />
              <Trend label="Deliverables" series={series.deliverables} total={series.deliverables.reduce((s: number, d: { value: number }) => s + d.value, 0)} range={range} grain={series.grain} />
              <Trend label="All activity" series={series.events} total={events.total} range={range} grain={series.grain} />
            </div>
          </Card>

          {/* ── Two column: Funnel + Traffic ──────────────────────────────── */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Funnel */}
            <Card title="Acquisition funnel" icon={Target}>
              <StatRow label="Ideas scored" value={num(acquisition?.scored)} note={`${pct(acquisition?.viewToScore)} of views`} />
              <StatRow label="Score → Signup" value={pct(acquisition?.scoreToSignup)} note={`${num(acquisition?.newUsers)} new`} />
              <StatRow label="Signup → Launch" value={pct(acquisition?.signupToLaunch)} note={`${num(acquisition?.newSprints)} launched`} />
              <StatRow label="Accounts, all time" value={num(acquisition?.registered)} note={`${num(acquisition?.launched)} ever launched`} />
            </Card>

            {/* Traffic sources + Top pages */}
            <div className="space-y-4">
              {(acquisition?.topSources?.length ?? 0) > 0 ? (
                <Card title="Traffic sources" icon={BarChart3}>
                  {acquisition.topSources.map((row: { name: string; count: number }) => (
                    <div key={row.name} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0 text-[0.8125rem] sm:text-[0.875rem]">
                      <span className="text-foreground truncate pr-2">{row.name}</span>
                      <span className="stat shrink-0 font-mono tabular-nums text-muted-foreground">{num(row.count)}</span>
                    </div>
                  ))}
                </Card>
              ) : (
                <Card title="Traffic sources" icon={BarChart3}>
                  <p className="text-[0.8125rem] text-muted-foreground py-2 italic">Direct traffic only recorded so far.</p>
                </Card>
              )}

              {(acquisition?.topPages?.length ?? 0) > 0 && (
                <Card title="Top pages" icon={ArrowRight}>
                  {acquisition.topPages.map((row: { name: string; count: number }) => (
                    <div key={row.name} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0 text-[0.8125rem] sm:text-[0.875rem]">
                      <span className="font-mono text-[0.75rem] sm:text-[0.8125rem] truncate pr-2">{row.name}</span>
                      <span className="stat shrink-0 font-mono tabular-nums text-muted-foreground">{num(row.count)}</span>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          </div>

          {/* ── North Star ────────────────────────────────────────────────── */}
          <Card title="North star · sprint completion">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex-1">
                {northStar?.completionRate == null ? (
                  <p className="text-[1.25rem] sm:text-[1.5rem] font-semibold leading-tight">No sprint finished yet.</p>
                ) : (
                  <p className="stat text-[2.5rem] sm:text-[3.25rem] leading-none tabular-nums font-bold">{pct(northStar.completionRate)}</p>
                )}
                <p className="mt-2 text-[0.8125rem] sm:text-[0.875rem] text-muted-foreground">
                  {northStar?.completionRate == null
                    ? `${num(northStar?.sprintsLaunched)} launched. Fills in after first completion.`
                    : `of launched sprints completed (${num(northStar.sprintsFinished)} of ${num(northStar.sprintsLaunched)})`}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 border-t border-border/40 pt-3 sm:border-0 sm:pt-0 sm:text-right">
                <div>
                  <p className="text-[0.6875rem] sm:text-[0.75rem] text-muted-foreground">Left something real</p>
                  <p className="stat mt-1 text-[1.25rem] sm:text-[1.5rem] font-bold tabular-nums">{num(northStar?.shipped)}</p>
                </div>
                <div>
                  <p className="text-[0.6875rem] sm:text-[0.75rem] text-muted-foreground">Verified by program</p>
                  <p className="stat mt-1 text-[1.25rem] sm:text-[1.5rem] font-bold tabular-nums">{pct(northStar?.verifiedShare)}</p>
                </div>
              </div>
            </div>
          </Card>

          {/* ── L3 Gate ───────────────────────────────────────────────────── */}
          <Card
            title="L3 gate"
            action={<Badge tone={verdictTone}>{(smokeTest?.decision?.verdict ?? 'NOT_ENOUGH_DATA').replace(/_/g, ' ')}</Badge>}
          >
            <p className="text-[1.125rem] sm:text-[1.25rem] font-semibold leading-snug">{smokeTest?.decision?.headline ?? '—'}</p>
            <p className="mt-1.5 max-w-prose text-[0.8125rem] sm:text-[0.875rem] leading-relaxed text-muted-foreground">
              {smokeTest?.decision?.detail ?? ''}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/50 pt-3 sm:grid-cols-4">
              {([['Yes', smokeTest?.counts?.YES], ['Maybe', smokeTest?.counts?.MAYBE], ['No', smokeTest?.counts?.NO]] as [string, number | undefined][]).map(
                ([l, v]) => (
                  <div key={l}>
                    <p className="text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">{l}</p>
                    <p className="stat mt-0.5 text-[1.25rem] sm:text-[1.5rem] font-bold tabular-nums">{num(v)}</p>
                  </div>
                )
              )}
              <div>
                <p className="text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">Correlation</p>
                <p className="stat mt-0.5 text-[1.25rem] sm:text-[1.5rem] font-bold tabular-nums">
                  {typeof smokeTest?.correlation === 'number' ? smokeTest.correlation.toFixed(2) : '–'}
                </p>
              </div>
            </div>
          </Card>

          {/* ── Stats Grid ────────────────────────────────────────────────── */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Funnel all-time */}
            <Card title="Funnel · all time" icon={Target}>
              <StatRow label="Ideas scored" value={num(funnel?.ideasScored)} />
              <StatRow label="L1 → L2" value={pct(funnel?.l1ToL2)} note={`${num(funnel?.scoresConverted)} converted`} />
              <StatRow label="Accounts" value={num(funnel?.usersTotal)} />
              <StatRow label="Setup finished" value={pct(funnel?.setupCompletion)} note={`${num(funnel?.sprintsCreated)} started wizard`} />
            </Card>

            {/* Engagement */}
            <Card title="Engagement · all time" icon={TrendingUp}>
              <StatRow label="Task completion" value={pct(engagement?.completionRate)} />
              <StatRow label="Tasks done" value={num(engagement?.tasksCompleted)} note={`${num(engagement?.tasksMissed)} missed`} />
              <StatRow label="Quit" value={num(engagement?.sprintsQuit)} note="chose to stop" />
              <StatRow label="Failed" value={num(engagement?.sprintsFailed)} note={`${num(engagement?.sprintsIncomplete)} ran out`} />
            </Card>

            {/* Quality + Privacy */}
            <Card title="Quality &amp; safety · all time" icon={ShieldCheck}>
              <StatRow label="Proof approval" value={pct(quality?.approvalRate)} note={`${num(quality?.proofApproved)} ok · ${num(quality?.proofRejected)} rejected`} />
              <StatRow label="Awaiting review" value={num(quality?.flaggedPending)} />
              <StatRow label="Open safety cases" value={num(quality?.safetyOpen)} />
              <StatRow label="Repeat sprinters" value={num(retention?.repeatSprinters)} />
              <StatRow label="Active in 90d" value={num(retention?.activeLast90Days)} />
              <StatRow label="Private · Cohort · Public" value={`${num(intensity?.PRIVATE)} · ${num(intensity?.COHORT)} · ${num(intensity?.PUBLIC)}`} />
            </Card>
          </div>

          {/* ── Recent Activity Quick View ─────────────────────────────────── */}
          {(events?.stream?.length ?? 0) > 0 && (
            <Card
              title="Recent Activity"
              icon={Activity}
              action={
                <button
                  type="button"
                  onClick={() => setActiveTab('events')}
                  className="flex items-center gap-1 font-mono text-[0.6875rem] text-primary hover:underline"
                >
                  View full log <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <ul className="space-y-1.5">
                {events.stream.slice(0, 5).map((evt) => (
                  <li key={evt.id} className="flex items-center justify-between gap-3 py-1.5 border-b border-border/40 last:border-0 text-[0.75rem] sm:text-[0.8125rem]">
                    <span className="font-mono text-foreground truncate">{evt.name}</span>
                    <span className="stat shrink-0 font-mono text-[0.6875rem] text-muted-foreground">{ago(evt.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <p className="text-[0.6875rem] text-muted-foreground/60 text-center py-2">
            Generated {String(metrics.generatedAt)}. No comparison between individual users is computed anywhere, by design.
          </p>
        </div>
      )}
    </div>
  );
}
