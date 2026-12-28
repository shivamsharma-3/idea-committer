'use client';

import { useState, type ReactNode } from 'react';

import {
  ArrowUpRight,
  Eye,
  UserPlus,
  Flag,
  CheckCircle2,
  Download,
  type LucideIcon,
} from 'lucide-react';
import { formatBucket } from '@/lib/range';
import type { Overview, Series } from '@/lib/admin';
import { Spark } from './trend';

const n = (num: number) => num.toLocaleString('en-US');
const pct = (num: number | null) => (num === null ? '—' : Math.round(num * 100) + '%');
const panel = 'min-w-0 rounded-2xl border bg-card p-5 sm:p-6';
const indicators = [
  ['views', 'Page views', Eye],
  ['signups', 'Signups', UserPlus],
  ['sprints', 'Launches', Flag],
  ['deliverables', 'Tasks done', CheckCircle2],
] as const;
type Metric = (typeof indicators)[number][0];

function Chart({ data, grain, label }: { data: Series; grain: 'day' | 'hour'; label: string }) {
  const [at, setAt] = useState(data.length - 1);
  const max = Math.max(...data.map((d) => d.value), 0);
  const top = Math.max(2, Math.ceil(max / 2) * 2);
  const date = (i: number) => formatBucket(data[i]!.bucket, grain);
  const tick = grain === 'day' ? date : (i: number) => data[i]!.bucket.slice(-2) + ':00';
  const current = data[at]!;
  return (
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{label}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {grain === 'hour' ? 'Hourly' : 'Daily'} · UTC
            {data.length === 365 ? ' · Latest 365 days' : ''}
          </p>
        </div>
        <output className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">
          {date(at)} · <strong>{n(current.value)}</strong>
        </output>
      </div>
      {max === 0 ? (
        <div className="grid h-52 place-items-center text-center text-sm text-muted-foreground">
          No activity recorded for these dates.
        </div>
      ) : (
        <div className="mt-7 flex gap-3 text-[11px] text-muted-foreground">
          <div className="flex h-40 flex-col items-end justify-between tabular-nums">
            {[top, top / 2, 0].map((v) => (
              <span key={v}>{n(v)}</span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative flex h-40 items-end justify-around border-y">
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed" />
              {data.map((d, i) => (
                <div
                  key={d.bucket}
                  className="flex h-full flex-1 items-end justify-center"
                  aria-hidden
                >
                  <span
                    className={
                      'block w-[69%] max-w-12 rounded-t-[4px] ' +
                      (at === i ? 'bg-primary' : 'bg-primary/40')
                    }
                    style={{ height: d.value ? 'max(2px,' + (d.value / top) * 100 + '%)' : 0 }}
                  />
                </div>
              ))}
              <input
                aria-label={'Inspect ' + label}
                aria-valuetext={date(at) + ' · ' + current.value}
                type="range"
                min={0}
                max={data.length - 1}
                value={at}
                onChange={(e) => setAt(Number(e.target.value))}
                onPointerMove={(e) => {
                  if (e.pointerType !== 'mouse') return;
                  const b = e.currentTarget.getBoundingClientRect();
                  setAt(
                    Math.max(
                      0,
                      Math.min(
                        data.length - 1,
                        Math.floor(((e.clientX - b.left) / b.width) * data.length),
                      ),
                    ),
                  );
                }}
                className="absolute inset-0 h-full w-full cursor-crosshair opacity-0"
              />
              <span className="pointer-events-none absolute inset-0 rounded-md [input:focus-visible+&]:ring-2 [input:focus-visible+&]:ring-primary" />
            </div>
            <div className="mt-3 flex justify-between">
              {[0, 1, 2, 3].map((i) => (
                <span key={i}>{tick(Math.round((i * (data.length - 1)) / 3))}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stats({
  title,
  rows,
  children,
}: {
  title: string;
  rows: [string, string | number][];
  children?: ReactNode;
}) {
  return (
    <section className={panel}>
      <h3 className="font-semibold">{title}</h3>
      {rows.length > 0 ? (
        <dl className="mt-3 divide-y">
          {rows.map(([key, val]) => (
            <div key={key} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
              <dt className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{key}</dt>
              <dd className="shrink-0 font-semibold tabular-nums">
                {typeof val === 'number' ? n(val) : val}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground">No records in this period.</p>
      )}
      {children}
    </section>
  );
}

function download(metrics: Overview) {
  const s = metrics.series;
  const csv = [
    'utc_bucket,page_views,new_accounts,sprint_launches,tasks_proved,events',
    ...s.views.map((point, i) =>
      [
        point.bucket,
        point.value,
        s.signups[i]!.value,
        s.sprints[i]!.value,
        s.deliverables[i]!.value,
        s.events[i]!.value,
      ].join(','),
    ),
  ].join('\r\n');
  const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = 'activity-' + (metrics.range === 'all' ? '365d' : metrics.range) + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function MetricsView({ metrics: m }: { metrics: Overview }) {
  const [metric, setMetric] = useState<Metric>('sprints');
  const {
    acquisition: a,
    operations: o,
    series,
    range,
    quality: q,
    northStar: s,
    engagement: e,
    retention: r,
    funnel: f,
    smokeTest,
  } = m;
  const totals = {
    views: a.views,
    signups: a.newUsers,
    sprints: a.newSprints,
    deliverables: o.proofs,
  };
  const cohort: [string, number][] = [
    ['Created an account', a.newUsers],
    ['Launched a sprint', o.activated],
    ['Completed a task', o.firstProof],
    ['Completed days 1 and 2', o.dayTwo],
  ];
  const badge = (Icon: LucideIcon) => <Icon className="size-4 shrink-0" aria-hidden />;
  const links = [
    ['Active sprints', o.active, 'people&filter=active'],
    ['In sprint review', o.reviews, 'people&filter=review'],
    ['Open safety cases', q.safetyOpen, 'queue'],
    ['Flags & reports', q.flaggedPending + o.reports, 'queue'],
  ] as const;
  return (
    <div className="space-y-5">
      <section className="relative isolate overflow-hidden rounded-[1.4rem] bg-[#10252b] px-6 py-7 text-[#fff8e9] sm:px-9 sm:py-9 lg:grid lg:grid-cols-[1.1fr_1fr] lg:gap-12">
        <svg
          viewBox="0 0 550 320"
          aria-hidden
          className="pointer-events-none absolute -bottom-12 -left-8 -z-10 w-[38rem] max-w-none opacity-25"
        >
          {Array.from({ length: 21 }, (_, i) => (
            <path
              key={i}
              d={`M -12 ${150 + i * 9} C 165 ${340 + i * 4}, 340 ${275 - i * 6}, ${505 + i * 9} ${-10 + i * 15}`}
              fill="none"
              stroke="#89bcae"
              strokeWidth=".75"
            />
          ))}
        </svg>
        <div className="flex flex-col justify-center">
          <p className="font-mono text-[11px] uppercase tracking-[.19em] text-[#edc480]">
            01 / The first two days
          </p>
          <h2 className="display mt-5 text-[2.35rem] leading-[1.04] text-inherit sm:text-5xl">
            {a.newUsers ? (
              <>
                <em className="text-[#edc480]">
                  {n(o.dayTwo)} of {n(a.newUsers)}
                </em>{' '}
                new users finished both tasks.
              </>
            ) : (
              <>
                Waiting for the <em className="text-[#edc480]">first signup.</em>
              </>
            )}
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#ccdbd8]">
            {a.newUsers
              ? 'Progress to date for accounts created in this period. Recent signups may still be on day one.'
              : 'No new accounts in this period. Choose a longer range to look back.'}
          </p>
        </div>
        <ol className="mt-6 grid gap-4 self-center lg:mt-0">
          {cohort.map(([label, value], index) => (
            <li key={label}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span>
                  <span className="mr-3 font-mono text-xs text-[#a1c4be]">0{index + 1}</span>
                  {label}
                </span>
                <span className="shrink-0 tabular-nums">
                  {n(value)}{' '}
                  <span className="ml-1 text-xs text-[#cbdbd7]">
                    {a.newUsers ? pct(value / a.newUsers) : '—'}
                  </span>
                </span>
              </div>
              <div className="mt-2 h-[3px] bg-white/15">
                <div
                  className="relative h-full bg-[#ecc582]"
                  style={{
                    width: (a.newUsers ? Math.min(100, (value / a.newUsers) * 100) : 0) + '%',
                  }}
                >
                  {value > 0 && (
                    <span className="absolute -right-1 -top-[2.5px] size-2 rotate-45 bg-[#ecc582]" />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <div className="flex items-center gap-4 pt-3">
        <h2 className="display text-3xl">Sprint activity</h2>
        <span aria-hidden className="h-px flex-1 bg-border" />
        <span className="eyebrow">02</span>
      </div>
      <div
        role="group"
        aria-label="Choose chart"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-4"
      >
        {indicators.map(([key, title, Icon]) => (
          <button
            type="button"
            key={key}
            aria-pressed={metric === key}
            onClick={() => setMetric(key)}
            className="group min-w-0 bg-card p-4 text-left transition-colors hover:bg-muted focus-visible:outline-offset-[-4px] aria-pressed:bg-[#173a38] aria-pressed:text-[#fffaef] sm:p-5"
          >
            <span className="flex items-center gap-2 text-[.8125rem] font-medium text-muted-foreground group-aria-pressed:text-[#fffaef]">
              {badge(Icon)}
              {title}
            </span>
            <span className="mt-2 flex flex-wrap items-end justify-between gap-2">
              <span className="stat break-all text-3xl leading-none tabular-nums sm:text-4xl">
                {n(totals[key])}
              </span>
              <Spark
                series={series[key]}
                className="hidden w-14 lg:block group-aria-pressed:[&_path]:stroke-primary-foreground"
              />
            </span>
          </button>
        ))}
      </div>
      <div className="grid items-stretch gap-4 lg:grid-cols-[1.85fr_1fr]">
        <Chart
          key={metric}
          label={indicators.find(([key]) => metric === key)![1]}
          data={series[metric]}
          grain={series.grain}
        />
        <section
          aria-label="Current activity"
          className="min-w-0 border-y border-primary/30 py-5 lg:px-3"
        >
          <h3 className="display text-3xl">On your desk</h3>
          <p className="mb-3 mt-1 font-mono text-xs text-muted-foreground">All accounts · now</p>
          <div className="divide-y">
            {links.map(([label, value, to]) => (
              <a
                key={label}
                href={'/admin?range=' + range + '&tab=' + to}
                className="group flex min-h-12 items-center justify-between gap-2 text-sm hover:text-primary"
              >
                <span>
                  {value > 0 && to === 'queue' && (
                    <span
                      aria-hidden
                      className="mr-2 inline-block size-2 rounded-full bg-destructive"
                    />
                  )}
                  {label}
                </span>
                <span className="flex items-center gap-3 font-mono">
                  {n(value)}
                  <ArrowUpRight className="size-4 opacity-60 group-hover:opacity-100" aria-hidden />
                </span>
              </a>
            ))}
          </div>
          <a
            className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary underline underline-offset-4"
            href="/admin?tab=research"
          >
            Read the research report <ArrowUpRight className="size-4" />
          </a>
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <p className="max-w-[66ch] leading-5">
          Includes the current partial {series.grain}. Launches use recorded launch events.{' '}
          {range === 'all' && 'Charts and CSV cover the latest 365 days. Totals cover all records.'}
        </p>
        <div className="flex items-center gap-5 text-primary">
          <button
            className="inline-flex min-h-9 items-center gap-1.5 font-medium"
            onClick={() => download(m)}
          >
            <Download size={15} />
            Export CSV
          </button>
          <a
            href={'/api/admin/metrics?range=' + range}
            target="_blank"
            rel="noreferrer"
            className="link"
          >
            JSON
          </a>
        </div>
      </div>

      <details className={panel}>
        <summary className="cursor-pointer font-semibold">
          Operations and sprint outcomes
          {o.mail.failed > 0 && (
            <span className="ml-2 text-sm text-destructive">{n(o.mail.failed)} failed emails</span>
          )}
        </summary>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Stats
            title="Activity in period"
            rows={[
              ['Scoring sessions', a.scored],
              ['Get Users campaigns', o.campaigns],
              ['Prospects contacted', o.prospects],
              ['Recorded events', m.eventCount],
            ]}
          />
          <Stats
            title="Reminder emails"
            rows={[
              ['Accepted by provider', o.mail.sent],
              ['Failed', o.mail.failed],
              ['Pending', o.mail.pending],
              ['Local simulations', o.mail.simulated],
            ]}
          >
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Based on send records created in this period. Inbox delivery is unverified.
            </p>
          </Stats>
          <Stats
            title="Sprint outcomes · all time"
            rows={[
              ['Launched', s.sprintsLaunched],
              ['Completed', s.sprintsFinished],
              ['Completion rate', pct(s.completionRate)],
              ['Paused', e.sprintsPaused],
              ['Quit', e.sprintsQuit],
              ['Failed or incomplete', e.sprintsFailed + e.sprintsIncomplete],
            ]}
          />
        </div>
      </details>
      <details className={panel}>
        <summary className="cursor-pointer font-semibold">Traffic sources and pages</summary>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Stats title="Views by source" rows={a.topSources.map((x) => [x.name, x.count])} />
          <Stats title="Top pages" rows={a.topPages.map((x) => [x.name, x.count])} />
        </div>
      </details>
      <details className={panel}>
        <summary className="cursor-pointer font-semibold">All-time product metrics</summary>
        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <Stats
            title="Account activity"
            rows={[
              ['Registered accounts', f.usersTotal],
              ['Idea scores', f.ideasScored],
              ['Converted scores', f.scoresConverted],
              ['Score conversion', pct(f.l1ToL2)],
              ['Setup completion', pct(f.setupCompletion)],
              ['Repeat sprinters', r.repeatSprinters],
              ['Repeat share of sprinters', pct(r.repeatRate)],
              ['Account activity · 90 days', r.activeLast90Days],
            ]}
          />
          <Stats
            title="Proof and support"
            rows={[
              ['Tasks proved', e.tasksCompleted],
              ['Days missed', e.tasksMissed],
              ['Skips approved', e.skipsGranted],
              ['Stuck days', e.stuckDays],
              ['Proof approval', pct(q.approvalRate)],
              ['Verified share', pct(s.verifiedShare)],
              ['Shipped outcomes', s.shipped],
              ['Outcomes per finish', pct(s.outcomeRate)],
            ]}
          />
          <Stats
            title="Accountability modes"
            rows={Object.entries(m.intensity).map(([mode, count]) => [mode.toLowerCase(), count])}
          />
        </div>
        <p className="mt-6 text-sm font-semibold">
          Paid plan survey · {smokeTest.total} responses · {pct(smokeTest.yesRate)} yes
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {smokeTest.decision.headline}. {smokeTest.decision.detail}
        </p>
      </details>
    </div>
  );
}
