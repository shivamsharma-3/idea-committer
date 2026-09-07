'use client';

import * as React from 'react';
import type { VisitorAnalytics } from '@/lib/admin';
import { Laptop, Smartphone, Tablet, Globe, Compass, Monitor } from 'lucide-react';
import { cn } from '@/lib/utils';

function StatCard({
  title,
  value,
  subtitle,
  badge,
  icon: Icon,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  badge?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="surface relative flex flex-col justify-between overflow-hidden p-5 sm:p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            {title}
          </p>
          <p className="stat mt-2 text-[2.25rem] font-semibold leading-none tabular-nums">
            {typeof value === 'number' ? value.toLocaleString() : value}
          </p>
        </div>
        {badge ? (
          badge
        ) : Icon ? (
          <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
            <Icon className="h-5 w-5" />
          </div>
        ) : null}
      </div>
      {subtitle && (
        <p className="mt-3 text-[0.8125rem] text-muted-foreground leading-snug">{subtitle}</p>
      )}
    </div>
  );
}

function DeviceIcon({ device }: { device: string }) {
  switch (device.toLowerCase()) {
    case 'mobile':
      return <Smartphone className="h-4 w-4 text-emerald-500" />;
    case 'tablet':
      return <Tablet className="h-4 w-4 text-amber-500" />;
    default:
      return <Laptop className="h-4 w-4 text-blue-500" />;
  }
}

export function VisitorAnalyticsView({ visitors }: { visitors: VisitorAnalytics }) {
  const {
    liveVisitors,
    totalUniqueVisitors,
    totalVisits,
    locationBreakdown,
    deviceBreakdown,
    browserBreakdown,
    osBreakdown,
  } = visitors;

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Live Active Visitors"
          value={liveVisitors}
          subtitle="Currently browsing on site (last 5 mins)"
          badge={
            <div className="flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-emerald-500 font-mono text-[0.75rem] font-medium">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              LIVE NOW
            </div>
          }
        />
        <StatCard
          title="Total Unique Visitors"
          value={totalUniqueVisitors}
          subtitle="Distinct visitors recorded in window"
          icon={Globe}
        />
        <StatCard
          title="Total Page Sessions"
          value={totalVisits}
          subtitle="Combined sessions across all pages"
          icon={Monitor}
        />
        <StatCard
          title="Avg. Pages / Visitor"
          value={totalUniqueVisitors > 0 ? (totalVisits / totalUniqueVisitors).toFixed(1) : '0'}
          subtitle="Sessions per unique visitor"
          icon={Compass}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Locations Breakdown */}
        <section className="surface p-5 sm:p-6">
          <div className="flex items-center justify-between border-b pb-4">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-primary" />
              <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.14em] text-foreground font-semibold">
                Visitor Locations
              </h3>
            </div>
            <span className="font-mono text-[0.6875rem] text-muted-foreground">
              {locationBreakdown.length} Countries
            </span>
          </div>

          {locationBreakdown.length === 0 ? (
            <p className="mt-6 text-center text-[0.875rem] text-muted-foreground py-6">
              No location data recorded yet in this timeframe.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {locationBreakdown.slice(0, 7).map((item) => (
                <div key={item.country} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-[0.8125rem]">
                    <span className="font-medium">
                      {item.country === 'Unknown' ? '🌐 Unknown / Local' : `📍 ${item.country}`}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="stat tabular-nums text-muted-foreground">
                        {item.count.toLocaleString()} visits
                      </span>
                      <span className="stat w-10 text-right tabular-nums font-semibold">
                        {item.percentage}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-500"
                      style={{ width: `${Math.max(item.percentage, 3)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Device Types Breakdown */}
        <section className="surface p-5 sm:p-6">
          <div className="flex items-center justify-between border-b pb-4">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-primary" />
              <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.14em] text-foreground font-semibold">
                Device Distribution
              </h3>
            </div>
          </div>

          {deviceBreakdown.length === 0 ? (
            <p className="mt-6 text-center text-[0.875rem] text-muted-foreground py-6">
              No device data recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {['Desktop', 'Mobile', 'Tablet'].map((devName) => {
                  const item = deviceBreakdown.find((d) => d.device.toLowerCase() === devName.toLowerCase());
                  const count = item?.count ?? 0;
                  const pct = item?.percentage ?? 0;

                  return (
                    <div
                      key={devName}
                      className="rounded-lg border bg-background/50 p-3.5 text-center"
                    >
                      <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
                        <DeviceIcon device={devName} />
                      </div>
                      <p className="mt-2 font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-muted-foreground">
                        {devName}
                      </p>
                      <p className="stat mt-1 text-[1.25rem] font-semibold tabular-nums">
                        {pct}%
                      </p>
                      <p className="text-[0.75rem] text-muted-foreground tabular-nums">
                        {count.toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Combined Progress Bar */}
              <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-secondary flex">
                {deviceBreakdown.map((item, idx) => {
                  const colors = ['bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-purple-500'];
                  return (
                    <div
                      key={item.device}
                      className={cn('h-full transition-all', colors[idx % colors.length])}
                      style={{ width: `${item.percentage}%` }}
                      title={`${item.device}: ${item.percentage}%`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Browser & OS Grids */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Browser Breakdown */}
        <section className="surface p-5 sm:p-6">
          <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.14em] text-muted-foreground border-b pb-3 font-semibold">
            Browsers Used
          </h3>
          <div className="mt-4 space-y-3">
            {browserBreakdown.length === 0 ? (
              <p className="text-[0.875rem] text-muted-foreground">No browser metrics.</p>
            ) : (
              browserBreakdown.slice(0, 5).map((item) => (
                <div key={item.browser} className="flex items-center justify-between text-[0.8125rem]">
                  <span className="font-medium text-foreground">{item.browser}</span>
                  <div className="flex items-center gap-3">
                    <span className="stat text-muted-foreground tabular-nums">{item.count} sessions</span>
                    <span className="stat font-mono font-semibold text-primary tabular-nums">{item.percentage}%</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Operating Systems Breakdown */}
        <section className="surface p-5 sm:p-6">
          <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.14em] text-muted-foreground border-b pb-3 font-semibold">
            Operating Systems
          </h3>
          <div className="mt-4 space-y-3">
            {osBreakdown.length === 0 ? (
              <p className="text-[0.875rem] text-muted-foreground">No OS metrics.</p>
            ) : (
              osBreakdown.slice(0, 5).map((item) => (
                <div key={item.os} className="flex items-center justify-between text-[0.8125rem]">
                  <span className="font-medium text-foreground">{item.os}</span>
                  <div className="flex items-center gap-3">
                    <span className="stat text-muted-foreground tabular-nums">{item.count} sessions</span>
                    <span className="stat font-mono font-semibold text-primary tabular-nums">{item.percentage}%</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
