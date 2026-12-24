'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { ProspectStage } from '@prisma/client';
import { ArrowRight, ExternalLink, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  STAGE_LABEL,
  STAGE_ORDER,
  nextStage,
  awaitingReply,
  funnelFromProspects,
} from '@/lib/acquire/prospects';

type Prospect = {
  id: string;
  name: string;
  url: string | null;
  channel: string | null;
  note: string | null;
  stage: ProspectStage;
  contactedAt: string | null;
  repliedAt: string | null;
};
const selectStyle = 'h-10 max-w-full rounded-md border bg-background px-2 text-sm';

export function PeopleList({
  initial,
  campaignId,
  waitingOnly,
  now,
}: {
  initial: Prospect[];
  campaignId: string;
  waitingOnly: boolean;
  now: number;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState(waitingOnly ? 'waiting' : 'all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const waiting = rows.filter((row) => awaitingReply(row, now));
  const counts = funnelFromProspects(
    rows.map((row) => ({
      ...row,
      contactedAt: row.contactedAt ? new Date(row.contactedAt) : null,
      repliedAt: row.repliedAt ? new Date(row.repliedAt) : null,
    })),
  );
  const filtered = rows.filter(
    (row) =>
      (filter === 'all' ||
        filter === row.stage ||
        (filter === 'waiting' && waiting.includes(row))) &&
      [row.name, row.channel, row.note]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  async function change(
    method: 'POST' | 'PATCH' | 'DELETE',
    data: Record<string, string>,
    form?: HTMLFormElement,
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const res = await fetch(
        '/api/acquire/prospects' + (method === 'DELETE' ? '?id=' + data.id : ''),
        {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: method === 'DELETE' ? undefined : JSON.stringify(data),
        },
      );
      const body = await res.json();
      if (!res.ok) {
        setError(body.message);
        return;
      }
      if (method === 'POST') {
        setRows([body.prospect, ...rows]);
        setFilter('all');
        setSearch('');
        form?.reset();
        setStatus('Person added.');
      } else if (method === 'DELETE') {
        setRows(rows.filter((row) => row.id !== data.id));
        setStatus('Person removed.');
      } else {
        setRows(rows.map((row) => (row.id === data.id ? body.prospect : row)));
        if (data.note !== undefined) setEditing('');
        setStatus(data.stage ? 'Stage updated.' : 'Note saved.');
      }
      router.refresh();
    } catch {
      setError('Could not save. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['Found', counts.found],
            ['Contacted', counts.contacted],
            ['Replied', counts.replied],
            ['Paying', counts.paying],
          ] as const
        ).map(([title, value]) => (
          <div
            key={title}
            className="flex items-center justify-between gap-1 rounded-xl border bg-card p-3 sm:p-4"
          >
            <dt className="text-sm text-muted-foreground">{title}</dt>
            <dd className="stat text-xl">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_1fr]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            void change(
              'POST',
              {
                campaignId,
                name: String(data.get('name')),
                url: String(data.get('url')),
                channel: String(data.get('channel')),
                note: String(data.get('note')),
              },
              form,
            );
          }}
          className={`space-y-4 rounded-2xl border bg-card p-5 text-sm ${rows.length ? 'order-last lg:order-first' : ''}`}
        >
          <h2 id="add-person" className="display scroll-mt-24 text-2xl">
            Add a person
          </h2>
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <label className="block">
              Name
              <Input
                name="name"
                className="mt-1"
                required
                maxLength={120}
                placeholder="Sam Taylor"
              />
            </label>
            <label className="block">
              Profile link (optional)
              <Input
                name="url"
                className="mt-1"
                type="url"
                pattern="https?://.+"
                maxLength={500}
                placeholder="https://…"
              />
            </label>
            <label className="block">
              Channel (optional)
              <Input name="channel" className="mt-1" maxLength={60} placeholder="Teachers’ group" />
            </label>
            <label className="block">
              Notes (optional)
              <Textarea
                name="note"
                rows={3}
                className="mt-1"
                maxLength={600}
                placeholder="What did they ask about?"
              />
            </label>
            <Button className="w-full">
              <Plus />
              Add person
            </Button>
          </fieldset>
        </form>
        <div className="min-w-0">
          {rows.length > 0 && (
            <a href="#add-person" className="link mb-3 inline-block text-sm lg:hidden">
              Add another person
            </a>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <Input
              type="search"
              aria-label="Search people"
              placeholder="Search names, channels or notes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className={selectStyle}
              aria-label="Filter by stage"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All stages ({rows.length})</option>
              <option value="waiting">Awaiting reply · 3+ days ({waiting.length})</option>
              {STAGE_ORDER.map((stage) => (
                <option key={stage} value={stage}>
                  {STAGE_LABEL[stage]}
                </option>
              ))}
            </select>
          </div>
          <p role="status" className="mt-2 text-sm text-primary">
            {status}
          </p>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {filtered.length === 0 && (
            <div className="mt-4 rounded-2xl border border-dashed p-6">
              <h2 className="display text-2xl">
                {rows.length ? 'No matches' : 'Start with one person'}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {rows.length
                  ? 'Try another stage or clear your search.'
                  : 'Save someone who has described the problem. Add a note so you remember what to ask.'}
              </p>
            </div>
          )}
          {filtered.map((row) => {
            const next = nextStage(row.stage);
            return (
              <article key={row.id} className="mt-4 rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="display text-2xl">{row.name}</h2>
                    <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      {row.channel}
                      {row.url && /^https?:\/\//i.test(row.url) && (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline"
                        >
                          Profile <ExternalLink size={12} />
                        </a>
                      )}
                    </p>
                  </div>
                  <select
                    className={selectStyle}
                    disabled={busy}
                    aria-label={'Stage for ' + row.name}
                    value={row.stage}
                    onChange={(e) => change('PATCH', { id: row.id, stage: e.target.value })}
                  >
                    {STAGE_ORDER.map((stage) => (
                      <option key={stage} value={stage}>
                        {STAGE_LABEL[stage]}
                      </option>
                    ))}
                  </select>
                </div>
                {waiting.includes(row) && (
                  <p className="mt-3 text-sm font-medium text-primary">
                    No reply for 3+ days. Check the thread before following up.
                  </p>
                )}
                {editing === row.id ? (
                  <form
                    className="my-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void change('PATCH', {
                        id: row.id,
                        note: String(new FormData(e.currentTarget).get('note')),
                      });
                    }}
                  >
                    <Textarea
                      name="note"
                      aria-label="Edit note"
                      defaultValue={row.note ?? ''}
                      maxLength={600}
                      disabled={busy}
                      autoFocus
                    />
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" disabled={busy}>
                        Save note
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="quiet"
                        onClick={() => setEditing('')}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="my-4 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                    {row.note || 'No notes yet.'}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t pt-4 text-sm">
                  {next && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => change('PATCH', { id: row.id, stage: next })}
                    >
                      {STAGE_LABEL[next]} <ArrowRight />
                    </Button>
                  )}
                  {row.stage !== 'DEAD' && (
                    <Link className="link" href={'/get-users/messaging?person=' + row.id}>
                      Draft message
                    </Link>
                  )}
                  {editing !== row.id && (
                    <button disabled={busy} onClick={() => setEditing(row.id)}>
                      Edit note
                    </button>
                  )}
                  <button
                    className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Remove ' + row.name + ' and their notes from this campaign?',
                        )
                      )
                        void change('DELETE', { id: row.id });
                    }}
                  >
                    Remove
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}
