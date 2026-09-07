import * as React from 'react';
import type { PersonRow } from '@/lib/admin';

/**
 * Everyone who signed up, and where they got to.
 *
 * Counts and statuses only. There is no column here for what anybody wrote,
 * and there should not be - running the beta does not require reading
 * somebody's check-ins, and the two paths that do surface them (moderation and
 * the safety protocol) exist for a reason this page does not share.
 *
 * The email is shown because it is the only handle you have on a person when
 * you need to talk to them, which at this size is the entire point.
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

/** Status as a word, in the product's own vocabulary rather than the enum's. */
const STATUS_LABEL: Record<string, string> = {
  SETUP: 'setting up',
  ACTIVE: 'running',
  PAUSED: 'paused',
  COMPLETED: 'finished',
  INCOMPLETE: 'ran out',
  FAILED: 'failed',
  QUIT: 'quit',
};

export function PeopleView({ people }: { people: PersonRow[] }) {
  if (people.length === 0) {
    return (
      <p className="mt-4 text-[0.9375rem] text-muted-foreground">
        Nobody has signed up yet. When somebody does, they appear here with whatever their
        sprint is doing.
      </p>
    );
  }

  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[46rem] border-collapse text-[0.875rem]">
        <thead>
          <tr className="border-b text-left">
            {['Email', 'Joined', 'Last seen', 'Sprint', 'Progress', 'Lifetime'].map((head) => (
              <th
                key={head}
                className="py-2.5 pr-4 text-[0.6875rem] font-medium uppercase tracking-[0.1em] text-muted-foreground"
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((person) => {
            const sprint = person?.current;
            const statusLabel = sprint?.status
              ? (STATUS_LABEL[sprint.status] ?? String(sprint.status).toLowerCase())
              : 'unknown';
            const intensityLabel = sprint?.intensityLevel
              ? String(sprint.intensityLevel).toLowerCase()
              : '';

            return (
              <tr key={person.id} className="border-b border-border/60 align-top">
                <td className="py-3 pr-4">
                  <span className="break-all">{person.email || 'Unknown user'}</span>
                  {person.bannedAt && (
                    <span className="ml-2 rounded-full bg-muted px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground">
                      banned
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4 text-muted-foreground">{ago(person.createdAt)}</td>
                <td className="py-3 pr-4 text-muted-foreground">{ago(person.lastActiveAt)}</td>

                <td className="py-3 pr-4">
                  {sprint ? (
                    <>
                      <span>{statusLabel}</span>
                      {intensityLabel && (
                        <span className="ml-2 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                          {intensityLabel}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">never started</span>
                  )}
                </td>

                <td className="py-3 pr-4 font-mono text-[0.8125rem] tabular-nums">
                  {sprint && (sprint.totalDuration ?? 0) > 0 ? (
                    <>
                      <span>
                        day {sprint.currentDay ?? 1}/{sprint.totalDuration}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        {sprint.done ?? 0} done
                        {(sprint.missed ?? 0) > 0 && ` · ${sprint.missed} missed`}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </td>

                <td className="py-3 font-mono text-[0.8125rem] tabular-nums text-muted-foreground">
                  {person.sprintCount ?? 0} started
                  {(person.finished ?? 0) > 0 && ` · ${person.finished} finished`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
