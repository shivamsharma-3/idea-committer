'use client';

import * as React from 'react';
import type { EventRow } from '@/lib/admin';
import { Search, Filter, ChevronRight, ChevronDown, Copy, Check, Terminal } from 'lucide-react';
import { cn } from '@/lib/utils';

function ago(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

function getEventCategoryBadge(eventName: string): { label: string; className: string } {
  const lower = eventName.toLowerCase();
  if (lower.includes('auth') || lower.includes('login') || lower.includes('signup') || lower.includes('user')) {
    return { label: 'Auth', className: 'bg-blue-500/10 text-blue-500 border-blue-500/20' };
  }
  if (lower.includes('sprint') || lower.includes('task') || lower.includes('plan')) {
    return { label: 'Sprint', className: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' };
  }
  if (lower.includes('proof') || lower.includes('verify') || lower.includes('submit')) {
    return { label: 'Proof', className: 'bg-purple-500/10 text-purple-500 border-purple-500/20' };
  }
  if (lower.includes('error') || lower.includes('fail') || lower.includes('flag')) {
    return { label: 'Alert', className: 'bg-rose-500/10 text-rose-500 border-rose-500/20' };
  }
  return { label: 'System', className: 'bg-secondary text-muted-foreground border-border' };
}

function EventItem({ event }: { event: EventRow }) {
  const [expanded, setExpanded] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const badge = getEventCategoryBadge(event.name);
  const hasProps = Boolean(
    event.props && typeof event.props === 'object' && Object.keys(event.props as object).length > 0
  );

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(JSON.stringify(event.props, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <li className="rounded-lg border border-border/50 bg-background/40 transition-all hover:bg-background/80">
      <div
        className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-3 text-[0.8125rem]"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground focus:outline-none"
            aria-label="Expand event details"
          >
            {expanded ? <ChevronDown className="h-4 w-4 text-primary" /> : <ChevronRight className="h-4 w-4" />}
          </button>

          <span
            className={cn(
              'inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-[0.05em]',
              badge.className
            )}
          >
            {badge.label}
          </span>

          <span className="truncate font-mono font-medium text-foreground">{event.name}</span>
        </div>

        <div className="flex items-center gap-3">
          {event.sprintId && (
            <span className="font-mono text-[0.6875rem] text-muted-foreground bg-secondary/80 px-2 py-0.5 rounded">
              sprint: {event.sprintId.slice(0, 8)}
            </span>
          )}
          {event.userId && (
            <span className="font-mono text-[0.6875rem] text-muted-foreground bg-secondary/80 px-2 py-0.5 rounded">
              user: {event.userId.slice(0, 8)}
            </span>
          )}
          <span className="stat font-mono text-[0.75rem] text-muted-foreground tabular-nums">
            {ago(event.createdAt)}
          </span>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-border/50 bg-muted/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-muted-foreground font-semibold flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" /> Payload Details
            </span>
            {hasProps && (
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 font-mono text-[0.6875rem] text-muted-foreground hover:text-foreground bg-background border px-2 py-1 rounded transition-colors"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy JSON'}
              </button>
            )}
          </div>

          {hasProps ? (
            <pre className="max-h-[16rem] overflow-auto rounded-md bg-zinc-950 p-3 font-mono text-[0.75rem] text-emerald-400 leading-relaxed border border-zinc-800">
              {JSON.stringify(event.props, null, 2)}
            </pre>
          ) : (
            <p className="font-mono text-[0.75rem] text-muted-foreground italic">No additional payload parameters.</p>
          )}

          <div className="flex flex-wrap gap-4 font-mono text-[0.6875rem] text-muted-foreground border-t border-border/30 pt-2">
            <span>Event ID: {event.id}</span>
            <span>Timestamp: {new Date(event.createdAt).toISOString()}</span>
          </div>
        </div>
      )}
    </li>
  );
}

export function EventLog({
  total,
  byName,
  stream,
}: {
  total: number;
  byName: { name: string; count: number }[];
  stream: EventRow[];
}) {
  const [search, setSearch] = React.useState('');
  const [selectedName, setSelectedName] = React.useState<string>('ALL');

  const filteredStream = React.useMemo(() => {
    return stream.filter((event) => {
      // Filter by category/event name
      if (selectedName !== 'ALL' && event.name !== selectedName) {
        return false;
      }
      // Filter by search query
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const propsStr = JSON.stringify(event.props ?? {}).toLowerCase();
      return (
        event.name.toLowerCase().includes(q) ||
        (event.userId && event.userId.toLowerCase().includes(q)) ||
        (event.sprintId && event.sprintId.toLowerCase().includes(q)) ||
        propsStr.includes(q)
      );
    });
  }, [stream, selectedName, search]);

  if (total === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed p-8 text-center">
        <p className="text-[0.9375rem] text-muted-foreground font-medium">
          No events recorded in this timeframe.
        </p>
        <p className="mt-1 text-[0.8125rem] text-muted-foreground">
          Widen the date range or wait for visitor / app interactions to trigger events.
        </p>
      </div>
    );
  }

  const peak = Math.max(...byName.map((row) => row.count), 1);

  return (
    <div className="mt-4 space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/30 p-3 rounded-lg border border-border/60">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search event name, user ID, sprint ID, or props..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-1.5 text-[0.8125rem] focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <select
            value={selectedName}
            onChange={(e) => setSelectedName(e.target.value)}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-[0.8125rem] focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="ALL">All Event Types ({byName.length})</option>
            {byName.map((row) => (
              <option key={row.name} value={row.name}>
                {row.name} ({row.count})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        {/* Event Counts Distribution */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground font-semibold">
              Event Types Breakdown
            </p>
            <span className="font-mono text-[0.6875rem] text-muted-foreground">
              {total.toLocaleString()} Total
            </span>
          </div>

          <ul className="space-y-1.5 max-h-[24rem] overflow-auto pr-1">
            {byName.map((row) => {
              const isSelected = selectedName === row.name;
              return (
                <li
                  key={row.name}
                  onClick={() => setSelectedName(isSelected ? 'ALL' : row.name)}
                  className={cn(
                    'relative cursor-pointer rounded-md transition-all border',
                    isSelected ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted/40'
                  )}
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 rounded-l-md bg-primary/15"
                    style={{ width: `${Math.max(3, (row.count / peak) * 100)}%` }}
                  />
                  <span className="relative flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="truncate font-mono text-[0.75rem] font-medium">{row.name}</span>
                    <span className="stat shrink-0 font-mono text-[0.75rem] tabular-nums font-semibold">
                      {row.count.toLocaleString()}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Live Interactive Stream */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground font-semibold">
              Stream Log ({filteredStream.length} shown)
            </p>
            {selectedName !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedName('ALL')}
                className="font-mono text-[0.6875rem] text-primary underline hover:text-primary/80"
              >
                Reset filter
              </button>
            )}
          </div>

          {filteredStream.length === 0 ? (
            <p className="py-8 text-center font-mono text-[0.8125rem] text-muted-foreground">
              No matching events found for standard search criteria.
            </p>
          ) : (
            <ul className="max-h-[32rem] overflow-y-auto space-y-2 pr-1 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
              {filteredStream.map((event) => (
                <EventItem key={event.id} event={event} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
