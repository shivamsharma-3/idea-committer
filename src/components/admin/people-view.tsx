'use client';

import * as React from 'react';
import { Trash2, MapPin } from 'lucide-react';
import type { PersonRow } from '@/lib/admin';

/**
 * Everyone who signed up, and where they got to.
 * Cards on mobile, table on sm+. Counts and statuses only.
 */

function ago(input: Date | string | null | undefined): string {
  if (!input) return '-';
  const date = typeof input === 'string' ? new Date(input) : input;
  if (isNaN(date.getTime())) return '-';
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

const STATUS_LABEL: Record<string, string> = {
  SETUP: 'setting up',
  ACTIVE: 'running',
  PAUSED: 'paused',
  COMPLETED: 'finished',
  INCOMPLETE: 'ran out',
  FAILED: 'failed',
  QUIT: 'quit',
};

const STATUS_COLOR: Record<string, string> = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  COMPLETED: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  PAUSED: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  FAILED: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  QUIT: 'bg-rose-500/10 text-rose-500',
  SETUP: 'bg-secondary text-muted-foreground',
  INCOMPLETE: 'bg-secondary text-muted-foreground',
};

function SprintProgress({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 flex-shrink-0 rounded-full bg-secondary overflow-hidden">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="stat shrink-0 font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
        {pct}%
      </span>
    </div>
  );
}

function ConfirmButton({
  label,
  icon: Icon,
  onClick,
  className = '',
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  className?: string;
}) {
  const [confirming, setConfirming] = React.useState(false);

  if (confirming) {
    return (
      <span className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => { setConfirming(false); onClick(); }}
          className="rounded px-1.5 py-0.5 text-[0.625rem] font-mono font-semibold bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 transition-colors"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="rounded px-1.5 py-0.5 text-[0.625rem] font-mono text-muted-foreground hover:text-foreground transition-colors"
        >
          Cancel
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      title={label}
      onClick={() => setConfirming(true)}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.06em] border transition-colors ${className}`}
    >
      <Icon className="size-3" />
      {label}
    </button>
  );
}

export function PeopleView({ people: initial }: { people: PersonRow[] }) {
  const [people, setPeople] = React.useState<PersonRow[]>(initial);
  const [busy, setBusy] = React.useState<Set<string>>(new Set());

  async function deleteUser(id: string) {
    if (busy.has(id)) return;
    setBusy((s) => new Set(s).add(id));
    try {
      const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setPeople((p) => p.filter((u) => u.id !== id));
      } else {
        console.error('Delete user failed', await res.text());
      }
    } finally {
      setBusy((s) => { const n = new Set(s); n.delete(id); return n; });
    }
  }

  async function deleteSprint(userId: string) {
    if (busy.has(`sprint:${userId}`)) return;
    setBusy((s) => new Set(s).add(`sprint:${userId}`));
    try {
      const res = await fetch(`/api/admin/users/${userId}/sprint`, { method: 'DELETE' });
      if (res.ok) {
        // Clear the current sprint on the local row so the UI updates immediately.
        setPeople((p) =>
          p.map((u) =>
            u.id === userId
              ? { ...u, current: null, sprintCount: Math.max(0, u.sprintCount - 1) }
              : u,
          ),
        );
      } else {
        console.error('Delete sprint failed', await res.text());
      }
    } finally {
      setBusy((s) => { const n = new Set(s); n.delete(`sprint:${userId}`); return n; });
    }
  }

  if (people.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed py-10 text-center">
        <p className="text-[0.9375rem] font-medium text-muted-foreground">No sign-ups yet.</p>
        <p className="mt-1 text-[0.8125rem] text-muted-foreground">
          When someone registers, they appear here with their sprint status.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Mobile card list */}
      <ul className="mt-4 space-y-3 sm:hidden">
        {people.map((person) => {
          const sprint = person?.current;
          const status = sprint?.status ?? null;
          const statusLabel = status ? (STATUS_LABEL[status] ?? String(status).toLowerCase()) : null;
          const statusColor = status ? (STATUS_COLOR[status] ?? 'bg-secondary text-muted-foreground') : null;
          const done = sprint?.done ?? 0;
          const total = sprint?.totalDuration ?? 0;
          const isUserBusy = busy.has(person.id);
          return (
            <li key={person.id} className={`rounded-xl border border-border bg-card p-4 space-y-3 transition-opacity ${isUserBusy ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[0.875rem] font-medium">{person.email || 'Unknown'}</p>
                  <p className="mt-0.5 font-mono text-[0.6875rem] text-muted-foreground">
                    Joined {ago(person.createdAt)} · last seen {ago(person.lastActiveAt)}
                  </p>
                  {person.location && (
                    <p className="mt-0.5 flex items-center gap-1 font-mono text-[0.6875rem] text-muted-foreground">
                      <MapPin className="size-3 shrink-0" />{person.location}
                    </p>
                  )}
                </div>
                {person.bannedAt && (
                  <span className="shrink-0 rounded-full bg-rose-500/10 px-2 py-0.5 font-mono text-[0.625rem] uppercase text-rose-500">banned</span>
                )}
              </div>
              {sprint ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusLabel && statusColor && (
                      <span className={`rounded-full px-2 py-0.5 font-mono text-[0.6875rem] uppercase tracking-[0.08em] ${statusColor}`}>{statusLabel}</span>
                    )}
                    {sprint.intensityLevel && (
                      <span className="font-mono text-[0.6875rem] uppercase text-muted-foreground">{String(sprint.intensityLevel).toLowerCase()}</span>
                    )}
                  </div>
                  {total > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-mono text-[0.6875rem] text-muted-foreground">
                        Day {sprint.currentDay ?? 1}/{total} · {done} done{(sprint.missed ?? 0) > 0 && ` · ${sprint.missed} missed`}
                      </p>
                      <SprintProgress done={done} total={total} />
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[0.8125rem] text-muted-foreground">Never started a sprint</p>
              )}
              <p className="font-mono text-[0.6875rem] text-muted-foreground border-t border-border/40 pt-2">
                {person.sprintCount ?? 0} sprint{(person.sprintCount ?? 0) !== 1 ? 's' : ''} started{(person.finished ?? 0) > 0 && ` · ${person.finished} finished`}
              </p>
              {/* Actions */}
              <div className="flex flex-wrap gap-1.5 border-t border-border/40 pt-2">
                {sprint && (
                  <ConfirmButton
                    label="Delete sprint"
                    icon={Trash2}
                    onClick={() => deleteSprint(person.id)}
                    className="border-amber-500/30 text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                  />
                )}
                <ConfirmButton
                  label="Delete user"
                  icon={Trash2}
                  onClick={() => deleteUser(person.id)}
                  className="border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                />
              </div>
            </li>
          );
        })}
      </ul>

      {/* Desktop table */}
      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-[0.875rem]">
          <thead>
            <tr className="border-b">
              {['Email', 'Location', 'Joined', 'Last seen', 'Sprint status', 'Progress', 'All time', 'Actions'].map((h) => (
                <th key={h} className="pb-2.5 pr-4 text-left font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground last:pr-0">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const sprint = person?.current;
              const status = sprint?.status ?? null;
              const statusLabel = status ? (STATUS_LABEL[status] ?? String(status).toLowerCase()) : null;
              const statusColor = status ? (STATUS_COLOR[status] ?? 'bg-secondary text-muted-foreground') : null;
              const done = sprint?.done ?? 0;
              const total = sprint?.totalDuration ?? 0;
              const isUserBusy = busy.has(person.id);
              return (
                <tr
                  key={person.id}
                  className={`border-b border-border/50 align-top hover:bg-muted/20 transition-colors ${isUserBusy ? 'opacity-50' : ''}`}
                >
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="break-all">{person.email || 'Unknown user'}</span>
                      {person.bannedAt && (
                        <span className="shrink-0 rounded-full bg-rose-500/10 px-2 py-0.5 font-mono text-[0.625rem] uppercase text-rose-500">banned</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    {person.location ? (
                      <span className="flex items-center gap-1 font-mono text-[0.75rem] text-muted-foreground whitespace-nowrap">
                        <MapPin className="size-3 shrink-0" />{person.location}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">{ago(person.createdAt)}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{ago(person.lastActiveAt)}</td>
                  <td className="py-3 pr-4">
                    {sprint && statusLabel && statusColor ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2 py-0.5 font-mono text-[0.6875rem] uppercase tracking-[0.06em] ${statusColor}`}>{statusLabel}</span>
                        {sprint.intensityLevel && (
                          <span className="font-mono text-[0.6875rem] uppercase text-muted-foreground">{String(sprint.intensityLevel).toLowerCase()}</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    {sprint && total > 0 ? (
                      <div className="space-y-1">
                        <p className="font-mono text-[0.6875rem] text-muted-foreground">
                          Day {sprint.currentDay ?? 1}/{total}{done > 0 && ` · ${done} done`}{(sprint.missed ?? 0) > 0 && ` · ${sprint.missed} missed`}
                        </p>
                        <SprintProgress done={done} total={total} />
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-mono text-[0.8125rem] tabular-nums text-muted-foreground">
                    {person.sprintCount ?? 0} started{(person.finished ?? 0) > 0 && ` · ${person.finished} finished`}
                  </td>
                  <td className="py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {sprint && (
                        <ConfirmButton
                          label="Del sprint"
                          icon={Trash2}
                          onClick={() => deleteSprint(person.id)}
                          className="border-amber-500/30 text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                        />
                      )}
                      <ConfirmButton
                        label="Del user"
                        icon={Trash2}
                        onClick={() => deleteUser(person.id)}
                        className="border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
