'use client';

import * as React from 'react';
import type { VisitorAnalytics } from '@/lib/admin';
import { Laptop, Smartphone, Tablet, Globe, Monitor, Compass } from 'lucide-react';
import { cn } from '@/lib/utils';

function BarRow({
  label,
  count,
  pct,
  color = 'bg-primary',
}: {
  label: string;
  count: number;
  pct: number;
  color?: string;
}) {
  return (
    <div className="space-y-1 py-2.5 border-b border-border/40 last:border-0">
      <div className="flex items-center justify-between gap-3 text-[0.875rem]">
        <span className="truncate">{label}</span>
        <div className="flex items-center gap-3 shrink-0">
          <span className="stat font-mono tabular-nums text-muted-foreground">
            {count.toLocaleString()}
          </span>
          <span className="stat w-10 text-right font-mono font-semibold tabular-nums">{pct}%</span>
        </div>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className={cn('h-full rounded-full transition-all duration-500', color)}
          style={{ width: `${Math.max(pct, 2)}%` }}
        />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.6875rem] font-medium uppercase tracking-[0.1em] text-muted-foreground">
          {label}
        </span>
        {Icon ? (
          <div className="rounded-md bg-muted p-1.5">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
        ) : null}
      </div>
      <p className="stat text-[1.875rem] leading-none tabular-nums sm:text-[2.25rem]">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
      {sub && <p className="text-[0.8125rem] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function SectionCard({
  title,
  icon: Icon,
  count,
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  count?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
          <h3 className="text-[0.8125rem] font-semibold">{title}</h3>
        </div>
        {count && <span className="font-mono text-[0.75rem] text-muted-foreground">{count}</span>}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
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
    cityBreakdown,
  } = visitors;
  const avgPages = totalUniqueVisitors > 0 ? (totalVisits / totalUniqueVisitors).toFixed(1) : '0';
  const deviceColors: Record<string, string> = {
    desktop: 'bg-blue-500',
    mobile: 'bg-emerald-500',
    tablet: 'bg-amber-500',
  };

  /** Convert a 2-letter ISO country code to a flag emoji. */
  function countryFlag(code: string): string {
    if (code === 'Local') return '🖥️';
    try {
      return code
        .toUpperCase()
        .split('')
        .map((c) => String.fromCodePoint(0x1f1e0 - 65 + c.charCodeAt(0)))
        .join('');
    } catch {
      return '🌐';
    }
  }

  function locationLabel(country: string): string {
    if (country === 'Local') return 'Local / Dev';
    return country;
  }

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Seen recently"
          value={liveVisitors}
          sub="In the last 5 minutes"
          icon={Globe}
        />
        <StatCard
          label="Est. visitors"
          value={totalUniqueVisitors}
          sub="Distinct visitor IDs"
          icon={Globe}
        />
        <StatCard label="Page visits" value={totalVisits} sub="All page visits" icon={Monitor} />
        <StatCard
          label="Pages / visitor"
          value={avgPages}
          sub="Visits per visitor"
          icon={Compass}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Locations */}
        <SectionCard
          title="Visitor locations"
          icon={Globe}
          count={`${locationBreakdown.filter((l) => l.country !== 'Local').length} countries`}
        >
          {locationBreakdown.length === 0 ? (
            <p className="py-6 text-center text-[0.875rem] text-muted-foreground">
              No location data yet.
            </p>
          ) : (
            <div>
              {locationBreakdown.slice(0, 8).map((item) => (
                <BarRow
                  key={item.country}
                  label={`${countryFlag(item.country)} ${locationLabel(item.country)}`}
                  count={item.count}
                  pct={item.percentage}
                  color={item.country === 'Local' ? 'bg-muted-foreground/40' : 'bg-primary'}
                />
              ))}
            </div>
          )}
        </SectionCard>

        {/* City breakdown — only shown when city data is available */}
        {cityBreakdown.length > 0 && (
          <SectionCard title="Top cities" icon={Globe} count={`${cityBreakdown.length} cities`}>
            <div>
              {cityBreakdown.slice(0, 8).map((item) => (
                <BarRow
                  key={item.city}
                  label={item.city}
                  count={item.count}
                  pct={item.percentage}
                  color="bg-violet-500"
                />
              ))}
            </div>
          </SectionCard>
        )}

        {/* Devices */}
        <SectionCard title="Device breakdown" icon={Laptop}>
          {deviceBreakdown.length === 0 ? (
            <p className="py-6 text-center text-[0.875rem] text-muted-foreground">
              No device data yet.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {['Desktop', 'Mobile', 'Tablet'].map((name) => {
                  const item = deviceBreakdown.find(
                    (d) => d.device.toLowerCase() === name.toLowerCase(),
                  );
                  const IconC =
                    name === 'Mobile' ? Smartphone : name === 'Tablet' ? Tablet : Laptop;
                  return (
                    <div key={name} className="rounded-lg border bg-muted/30 p-3 text-center">
                      <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
                        <IconC
                          className={cn(
                            'h-4 w-4',
                            name === 'Mobile'
                              ? 'text-emerald-500'
                              : name === 'Tablet'
                                ? 'text-amber-500'
                                : 'text-blue-500',
                          )}
                        />
                      </div>
                      <p className="font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground">
                        {name}
                      </p>
                      <p className="stat mt-1 text-[1.25rem] font-bold tabular-nums">
                        {item?.percentage ?? 0}%
                      </p>
                      <p className="font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
                        {(item?.count ?? 0).toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>
              {/* Stacked bar */}
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-secondary">
                {deviceBreakdown.map((item) => (
                  <div
                    key={item.device}
                    className={cn(
                      'h-full transition-all',
                      deviceColors[item.device.toLowerCase()] ?? 'bg-primary',
                    )}
                    style={{ width: `${item.percentage}%` }}
                    title={`${item.device}: ${item.percentage}%`}
                  />
                ))}
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Browsers */}
        <SectionCard title="Browsers">
          {browserBreakdown.length === 0 ? (
            <p className="py-4 text-center text-[0.875rem] text-muted-foreground">
              No browser metrics.
            </p>
          ) : (
            <div>
              {browserBreakdown.slice(0, 6).map((item) => (
                <BarRow
                  key={item.browser}
                  label={item.browser}
                  count={item.count}
                  pct={item.percentage}
                  color="bg-blue-500"
                />
              ))}
            </div>
          )}
        </SectionCard>

        {/* OS */}
        <SectionCard title="Operating systems">
          {osBreakdown.length === 0 ? (
            <p className="py-4 text-center text-[0.875rem] text-muted-foreground">No OS metrics.</p>
          ) : (
            <div>
              {osBreakdown.slice(0, 6).map((item) => (
                <BarRow
                  key={item.os}
                  label={item.os}
                  count={item.count}
                  pct={item.percentage}
                  color="bg-violet-500"
                />
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
