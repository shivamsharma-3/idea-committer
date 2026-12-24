'use client';
import { useState, useRef } from 'react';
import type { PersonRow, loadPeople } from '@/lib/admin-people';
import { Button } from '@/components/ui/button';
import { ChevronDown, Eye, Search, ShieldAlert } from 'lucide-react';

type Roster = Awaited<ReturnType<typeof loadPeople>>;
const filters = [
  ['all', 'All users'],
  ['active', 'Active sprint'],
  ['paused', 'Paused sprint'],
  ['review', 'In review'],
  ['completed', 'Ever finished'],
  ['quit', 'Ever quit'],
  ['unstarted', 'No launch'],
  ['restricted', 'Restricted'],
  ['campaign', 'Active campaign'],
];
const time = (date: string) => date.slice(0, 16).replace('T', ' ') + ' UTC';
const field = 'min-h-11 min-w-0 rounded-lg border bg-card px-3 text-sm';
const actions = {
  revoke: [
    'Sign out everywhere',
    'Ends current sessions and invalidates unused sign-in links. The user can sign in again.',
  ],
  restrict: [
    'Restrict access',
    'Signs the user out and blocks access and scheduled reminders until restored. Sprint dates stay in place.',
  ],
  restore: ['Restore access', 'Allows new sign-ins. Existing sprint cooldowns stay in place.'],
  sprint: [
    'Delete sprint',
    'Permanently deletes the selected sprint, tasks and proof. This cannot be undone.',
  ],
  account: [
    'Delete account',
    'Permanently deletes the account and its associated sprints and campaigns. This cannot be undone.',
  ],
} as const;
type Action = keyof typeof actions;

async function request(path: string, method = 'GET', data?: object) {
  const res = await fetch('/api/admin/users' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  const result = await res.json();
  if (!res.ok)
    throw Error(
      res.status === 401
        ? 'Session expired. Reload to sign in.'
        : result.message || 'Could not complete this action.',
    );
  return result;
}

function Account({
  person: p,
  refresh,
}: {
  person: PersonRow;
  refresh: (message: string) => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sprint = p.current;
  const remove = action === 'account' || action === 'sprint';
  const choices: Action[] = ['revoke', p.bannedAt ? 'restore' : 'restrict'];
  if (sprint) choices.push('sprint');
  choices.push('account');

  async function run(reveal = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const path = '/' + p.id;
      if (reveal) {
        if (email) setEmail('');
        else setEmail((await request(path)).email);
        return;
      }
      if (!action) return;
      if (remove && confirm !== 'DELETE') return;
      if (action === 'sprint' && sprint) {
        await request(path + '/sprint', 'DELETE', {
          sprintId: sprint.id,
          updatedAt: sprint.updatedAt,
          confirm,
        });
      } else if (action === 'account') {
        await request(path, 'DELETE', { userId: p.id, version: p.version, confirm });
      } else {
        await request(path, 'PATCH', { version: p.version, action });
      }
      setAction(null);
      await refresh(
        {
          sprint: 'Sprint deleted.',
          account: 'Account deleted.',
          restore: 'Access restored.',
          restrict: 'Access restricted.',
          revoke: 'Sessions revoked.',
        }[action],
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm the change. Refresh the list.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-t bg-muted/30 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="break-all font-medium">{email || p.email}</span>
        <button
          type="button"
          className="inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline"
          disabled={busy}
          onClick={() => run(true)}
        >
          <Eye size={15} />
          {email ? 'Hide email' : 'Reveal email'}
        </button>
      </div>
      <p className="break-all text-xs text-muted-foreground">User ID · {p.id}</p>
      <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Joined', time(p.createdAt)],
          ['Last recorded activity', time(p.lastActiveAt)],
          ['Time zone', p.timezone],
          [
            'History',
            p.sprintCount +
              ' launched · ' +
              p.finished +
              ' finished · ' +
              p.campaigns +
              ' campaigns',
          ],
          [
            'Sprint progress',
            sprint
              ? sprint.done +
                ' proved · ' +
                sprint.skipped +
                ' skipped · ' +
                sprint.missed +
                ' missed'
              : 'No sprint launched',
          ],
          [
            'Emails',
            'Daily ' + (p.daily ? 'on' : 'off') + ' · Recovery ' + (p.recovery ? 'on' : 'off'),
          ],
          ...(p.cooldownUntil ? [['Cooldown until', time(p.cooldownUntil)]] : []),
          ...(p.mutedUntil && Date.parse(p.mutedUntil) > Date.now()
            ? [['Snoozed until', time(p.mutedUntil)]]
            : []),
          ...(sprint
            ? [['Selected sprint', sprint.intensityLevel.toLowerCase() + ' · ' + sprint.id]]
            : []),
        ].map(([term, value]) => (
          <div key={term}>
            <dt className="mb-1 text-xs text-muted-foreground">{term}</dt>
            <dd className="[overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
        {choices.map((key) => (
          <Button
            key={key}
            variant="outline"
            disabled={busy}
            aria-pressed={action === key}
            className={key === 'sprint' || key === 'account' ? 'text-destructive' : ''}
            onClick={() => {
              setAction(key);
              setConfirm('');
              setError('');
            }}
          >
            {actions[key][0]}
          </Button>
        ))}
      </div>
      {action && (
        <div className="mt-4 rounded-xl border bg-card p-4 text-sm">
          <h4 className="flex items-center gap-2 font-semibold">
            <ShieldAlert size={17} />
            {actions[action][0]}?
          </h4>
          <p className="my-2 leading-6">{actions[action][1]}</p>
          <p className="mb-3 break-all font-mono text-xs">
            Target · {action === 'sprint' ? sprint?.id : p.id}
          </p>
          {remove && (
            <label className="mb-3 block">
              Type DELETE to confirm
              <input
                className={field + ' mt-2 block w-full max-w-sm'}
                autoComplete="off"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button disabled={busy || (remove && confirm !== 'DELETE')} onClick={() => run()}>
              {busy ? 'Saving…' : 'Confirm ' + actions[action][0].toLowerCase()}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function PeopleView({ initial, initialFilter }: { initial: Roster; initialFilter: string }) {
  const [roster, setRoster] = useState(initial);
  const [term, setTerm] = useState('');
  const [criteria, setCriteria] = useState({ query: '', filter: initialFilter, sort: 'newest' });
  const [open, setOpen] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const sequence = useRef(0);
  async function search(next = criteria, more = false, notice = '') {
    const id = ++sequence.current;
    setPending(true);
    setError('');
    setMessage(notice);
    if (!more) setOpen('');
    try {
      const page: Roster = await request('', 'POST', {
        ...next,
        cursor: more ? roster.nextCursor : null,
      });
      if (id !== sequence.current) return;
      setRoster(more ? { ...page, people: [...roster.people, ...page.people] } : page);
      setCriteria(next);
    } catch (e) {
      if (id === sequence.current)
        setError(e instanceof Error ? e.message : 'Could not load accounts.');
    } finally {
      if (id === sequence.current) setPending(false);
    }
  }
  return (
    <section aria-busy={pending}>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search({ ...criteria, query: term.trim() });
        }}
      >
        <div className="flex w-full flex-1 basis-72 gap-2">
          <input
            aria-label="Email or user ID"
            className={field + ' flex-1'}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Email or user ID"
            maxLength={180}
            autoComplete="off"
          />
          <Button type="submit" className="h-11">
            <Search />
            Search
          </Button>
        </div>
        <select
          aria-label="Filter users"
          className={field}
          value={criteria.filter}
          onChange={(e) => search({ ...criteria, filter: e.target.value, query: term.trim() })}
        >
          {filters.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort users"
          className={field}
          value={criteria.sort}
          onChange={(e) => search({ ...criteria, sort: e.target.value, query: term.trim() })}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="activity">Last activity</option>
        </select>
        <button
          type="button"
          className="min-h-11 px-3 text-sm text-primary hover:underline"
          onClick={() => {
            setTerm('');
            search({ query: '', filter: 'all', sort: 'newest' });
          }}
        >
          Reset
        </button>
      </form>
      <p role="status" className="my-4 text-sm text-muted-foreground">
        {message}{' '}
        {pending ? 'Loading…' : roster.people.length + ' of ' + roster.total + ' accounts'}
        {criteria.query ? ' · Search applied' : ''}
      </p>
      {error && (
        <p role="alert" className="mb-4 rounded-lg border p-3 text-sm text-destructive">
          {error}{' '}
          <button className="underline" onClick={() => search()}>
            Reload users
          </button>
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_24px] gap-4 bg-muted/60 px-5 py-3 text-xs font-semibold text-muted-foreground md:grid">
          <span>Account</span>
          <span>Latest sprint</span>
          <span>Tasks proved</span>
          <span>Last activity</span>
        </div>
        {!roster.people.length && (
          <p className="p-9 text-center text-sm text-muted-foreground">
            No matching accounts. Try another email or reset filters.
          </p>
        )}
        {roster.people.map((p) => {
          const s = p.current;
          return (
            <div key={p.id} className="border-t first:border-none">
              <button
                type="button"
                aria-expanded={open === p.id}
                disabled={pending}
                onClick={() => setOpen(open === p.id ? '' : p.id)}
                className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 p-4 text-left text-sm hover:bg-muted/40 aria-expanded:bg-primary/10 md:grid-cols-[1.4fr_1fr_1fr_1fr_24px] md:p-5"
              >
                <span className="min-w-0">
                  <span className="block break-all font-medium">{p.email}</span>
                  <span className="mt-1 block font-mono text-xs text-muted-foreground">
                    {p.id.slice(0, 8)}{' '}
                    {p.bannedAt && <b className="text-destructive">Restricted</b>}
                  </span>
                </span>
                <span
                  className={
                    'w-fit rounded-md px-2 py-1 text-xs font-medium capitalize ' +
                    (s?.review
                      ? 'bg-amber-500/15'
                      : s?.status === 'ACTIVE'
                        ? 'bg-primary/10 text-primary'
                        : 'bg-muted')
                  }
                >
                  {s?.review ? 'In review' : (s?.status.toLowerCase() ?? 'No launch')}
                </span>
                <span>
                  {s?.totalDuration ? (
                    <>
                      <span className="text-xs tabular-nums">
                        {s.done} of {s.totalDuration} proved
                      </span>
                      <span className="mt-1 block h-1.5 max-w-32 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full bg-primary"
                          style={{ width: (s.done / s.totalDuration) * 100 + '%' }}
                        />
                      </span>
                    </>
                  ) : (
                    '—'
                  )}
                </span>
                <span className="text-xs text-muted-foreground">{p.lastActiveAt.slice(0, 10)}</span>
                <ChevronDown
                  className={'hidden size-4 md:block ' + (open === p.id ? 'rotate-180' : '')}
                />
              </button>
              {open === p.id && (
                <Account person={p} refresh={(message) => search(criteria, false, message)} />
              )}
            </div>
          );
        })}
      </div>
      {roster.nextCursor && (
        <Button
          variant="outline"
          className="mt-5"
          disabled={pending}
          onClick={() => search(criteria, true)}
        >
          Load more users
        </Button>
      )}
    </section>
  );
}
