'use client';

import { useSearchParams } from 'next/navigation';
import * as React from 'react';
import type { EventRow } from '@/lib/admin';
import {
  Search,
  Filter,
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  Terminal,
  Clock,
  Hash,
  User,
} from 'lucide-react';
import { cn } from '@/lib/utils';

function ago(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return `${Math.max(1, seconds)}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

function getEventCategoryBadge(eventName: string): { label: string; className: string } {
  const lower = eventName.toLowerCase();
  if (
    lower.includes('auth') ||
    lower.includes('login') ||
    lower.includes('signup') ||
    lower.includes('user')
  ) {
    return {
      label: 'Auth',
      className: 'bg-blue-500/10 text-blue-800 dark:text-blue-300 border-blue-500/20',
    };
  }
  if (lower.includes('sprint') || lower.includes('task') || lower.includes('plan')) {
    return {
      label: 'Sprint',
      className: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/20',
    };
  }
  if (lower.includes('proof') || lower.includes('verify') || lower.includes('submit')) {
    return {
      label: 'Proof',
      className: 'bg-purple-500/10 text-purple-800 dark:text-purple-300 border-purple-500/20',
    };
  }
  if (lower.includes('error') || lower.includes('fail') || lower.includes('flag')) {
    return {
      label: 'Alert',
      className: 'bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-500/20',
    };
  }
  return { label: 'System', className: 'bg-muted text-muted-foreground border-border' };
}

function EventItem({ event }: { event: EventRow }) {
  const [expanded, setExpanded] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const badge = getEventCategoryBadge(event.name);
  const hasProps = Boolean(
    event.props && typeof event.props === 'object' && Object.keys(event.props as object).length > 0,
  );

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard
      .writeText(JSON.stringify(event.props, null, 2))
      .catch(() => setCopied(false));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <li className="rounded-lg border border-border/50 bg-background/50 transition-colors hover:bg-muted/30">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 p-2.5 sm:p-3 text-[0.8125rem]"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="text-muted-foreground shrink-0">
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-foreground" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </span>

          <span
            className={cn(
              'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold uppercase tracking-wider',
              badge.className,
            )}
          >
            {badge.label}
          </span>

          <span className="truncate font-mono font-medium text-foreground text-[0.75rem] sm:text-[0.8125rem]">
            {event.name}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
          {event.userId && (
            <span className="hidden font-mono text-[0.6875rem] text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded md:inline">
              u/{event.userId.slice(0, 6)}
            </span>
          )}
          <span className="stat font-mono text-[0.6875rem] sm:text-[0.75rem] tabular-nums whitespace-nowrap">
            {ago(event.createdAt)}
          </span>
        </span>
      </button>

      {expanded && (
        <div className="border-t border-border/50 bg-muted/20 p-3 sm:p-4 space-y-3 text-[0.75rem]">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground font-semibold flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" /> Payload Details
            </span>
            {hasProps && (
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 font-mono text-[0.6875rem] text-muted-foreground hover:text-foreground bg-background border border-border/80 px-2 py-0.5 rounded transition-colors"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copied ? 'Copied' : 'Copy JSON'}
              </button>
            )}
          </div>

          {hasProps ? (
            <pre className="max-h-[14rem] overflow-auto rounded-md bg-zinc-950 p-3 font-mono text-[0.6875rem] text-emerald-400 leading-relaxed border border-zinc-800">
              {JSON.stringify(event.props, null, 2)}
            </pre>
          ) : (
            <p className="font-mono text-[0.6875rem] text-muted-foreground italic">
              No additional payload parameters.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[0.625rem] text-muted-foreground border-t border-border/30 pt-2">
            <span className="flex items-center gap-1 break-all">
              <Hash className="h-3 w-3" /> ID: {event.id}
            </span>
            {event.userId && (
              <span className="flex items-center gap-1 break-all">
                <User className="h-3 w-3" /> User: {event.userId}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" /> {new Date(event.createdAt).toISOString()}
            </span>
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
  compact = false,
  selected,
}: {
  total: number;
  byName: { name: string; count: number }[];
  stream: EventRow[];
  compact?: boolean;
  selected?: string;
}) {
  const [search, setSearch] = React.useState('');
  const selectedName = selected ?? 'ALL';

  const params = useSearchParams();
  function setSelectedName(name: string) {
    const p = new URLSearchParams(params.toString());
    if (name === 'ALL') p.delete('event');
    else p.set('event', name);
    setSearch('');
    window.location.assign('/admin?' + p.toString());
  }

  const filteredStream = React.useMemo(() => {
    return stream.filter((event) => {
      if (selectedName !== 'ALL' && event.name !== selectedName) {
        return false;
      }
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
      <div className="rounded-lg border border-dashed p-6 text-center">
        <p className="text-[0.875rem] text-muted-foreground font-medium">
          No events recorded in this timeframe.
        </p>
        <p className="mt-1 text-[0.75rem] text-muted-foreground">
          Widen the date range or wait for visitor interactions to trigger events.
        </p>
      </div>
    );
  }

  const peak = Math.max(...byName.map((row) => row.count), 1);

  return (
    <div className="space-y-4">
      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-muted/20 p-2.5 rounded-lg border border-border/50">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            aria-label="Search recent events"
            placeholder="Search recent events or IDs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1 text-[0.75rem] sm:text-[0.8125rem] focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <select
            aria-label="Event type"
            style={{ maxWidth: '100%' }}
            value={selectedName}
            onChange={(e) => setSelectedName(e.target.value)}
            className="rounded-md border border-input bg-background px-2.5 py-1 text-[0.75rem] sm:text-[0.8125rem] focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="ALL">All Types ({byName.length})</option>
            {byName.map((row) => (
              <option key={row.name} value={row.name}>
                {row.name} ({row.count})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className={cn(
          'grid gap-4',
          compact ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]',
        )}
      >
        {/* Event Breakdown (collapsible / compact) */}
        {!compact && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <p className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground font-semibold">
                Event Breakdown
              </p>
              <span className="font-mono text-[0.6875rem] text-muted-foreground">
                {total.toLocaleString()} total
              </span>
            </div>

            <ul className="space-y-1 max-h-[16rem] sm:max-h-[20rem] overflow-y-auto pr-1">
              {byName.map((row) => {
                const isSelected = selectedName === row.name;
                return (
                  <li key={row.name}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedName(isSelected ? 'ALL' : row.name)}
                      className={cn(
                        'relative min-h-11 w-full text-left cursor-pointer rounded-md transition-colors border',
                        isSelected
                          ? 'border-primary bg-primary/10'
                          : 'border-transparent hover:bg-muted/40',
                      )}
                    >
                      <span
                        aria-hidden
                        className="absolute inset-y-0 left-0 rounded-l-md bg-primary/15"
                        style={{ width: `${Math.max(3, (row.count / peak) * 100)}%` }}
                      />
                      <span className="relative flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className="truncate font-mono text-[0.6875rem] sm:text-[0.75rem] font-medium">
                          {row.name}
                        </span>
                        <span className="stat shrink-0 font-mono text-[0.6875rem] tabular-nums font-semibold">
                          {row.count.toLocaleString()}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Stream Log - Scrollable Box */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <p className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground font-semibold">
              Event Log ({filteredStream.length} shown)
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
            <p className="py-8 text-center font-mono text-[0.75rem] text-muted-foreground">
              No matching events found.
            </p>
          ) : (
            <div className="rounded-lg border border-border/60 bg-card/40 p-1.5">
              <ul className="max-h-[18rem] sm:max-h-[22rem] overflow-y-auto space-y-1.5 pr-1">
                {filteredStream.map((event) => (
                  <EventItem key={event.id} event={event} />
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
