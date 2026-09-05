'use client';

import * as React from 'react';
import { ArrowRight, ExternalLink, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { STAGE_LABEL, STAGE_ORDER, nextStage } from '@/lib/acquire/prospects';
import { cn } from '@/lib/utils';

/**
 * The list of actual people, kept by hand.
 *
 * Nothing here is scraped and nothing is generated. `note` is the sentence the
 * person themselves wrote, copied across by whoever is doing the outreach, and
 * it is deliberately the only field with any length to it - it is what makes a
 * message read as addressed to somebody rather than to a list, and a model
 * filling it in would remove the entire reason it exists.
 */

type Prospect = {
  id: string;
  name: string;
  url: string | null;
  channel: string | null;
  note: string | null;
  stage: string;
};

export function PeopleList({ initial }: { initial: Prospect[] }) {
  const [rows, setRows] = React.useState<Prospect[]>(initial);
  const [name, setName] = React.useState('');
  const [url, setUrl] = React.useState('');
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (busy || name.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/acquire/prospects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), url: url.trim(), note: note.trim() }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.message ?? 'That did not save. Try again.');
        return;
      }
      setRows((prev) => [body.prospect, ...prev]);
      setName('');
      setUrl('');
      setNote('');
    } catch {
      setError('The network dropped. Nothing was lost, so try again.');
    } finally {
      setBusy(false);
    }
  }

  async function move(id: string, stage: string) {
    const previous = rows;
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, stage } : row)));
    try {
      const response = await fetch('/api/acquire/prospects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, stage }),
      });
      if (!response.ok) setRows(previous);
    } catch {
      setRows(previous);
    }
  }

  async function remove(id: string) {
    const previous = rows;
    setRows((prev) => prev.filter((row) => row.id !== id));
    try {
      const response = await fetch(`/api/acquire/prospects?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!response.ok) setRows(previous);
    } catch {
      setRows(previous);
    }
  }

  return (
    <div>
      {/* ---- Add ------------------------------------------------------------ */}
      <form onSubmit={add} className="surface p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="p-name" className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
              Who
            </label>
            <Input
              id="p-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder="Name, or the handle you found"
              className="mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="p-url" className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
              Where you found them
            </label>
            <Input
              id="p-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              maxLength={500}
              placeholder="https://…"
              className="mt-1.5"
            />
          </div>
        </div>

        <div className="mt-3">
          <label htmlFor="p-note" className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            What they said
          </label>
          <Textarea
            id="p-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={600}
            placeholder="Their own words about the problem. This is the line your message opens with."
            className="mt-1.5"
          />
        </div>

        {error && (
          <p className="mt-3 border-l-2 border-clay bg-clay/[0.06] px-4 py-2.5 text-[0.875rem]">
            {error}
          </p>
        )}

        <div className="mt-4">
          <Button type="submit" disabled={busy || name.trim().length === 0}>
            <span className="cta-fill" aria-hidden />
            <Plus className="size-4" />
            <span data-label>Add</span>
          </Button>
        </div>
      </form>

      {/* ---- The list ------------------------------------------------------- */}
      {rows.length === 0 ? (
        <p className="mt-8 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Nobody yet. Add the people as you find them and the funnel below stops being a number you
          typed and starts being a list you can act on.
        </p>
      ) : (
        <ul className="mt-6 space-y-2">
          {rows.map((row) => {
            const next = nextStage(row.stage as never);
            const dead = row.stage === 'DEAD';

            return (
              <li key={row.id} className={cn('surface p-4', dead && 'opacity-60')}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[0.9375rem] font-medium">{row.name}</span>
                  {row.url && (
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="link inline-flex items-center gap-1 text-[0.8125rem]"
                    >
                      source
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                  <span className="ml-auto font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
                    {STAGE_LABEL[row.stage as keyof typeof STAGE_LABEL]}
                  </span>
                </div>

                {row.note && (
                  <p className="mt-2 border-l-2 border-border pl-3 text-[0.875rem] leading-relaxed text-muted-foreground">
                    {row.note}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {next && (
                    <Button variant="quiet" onClick={() => move(row.id, next)} className="h-8 px-3 text-[0.8125rem]">
                      <span data-label>{STAGE_LABEL[next]}</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  )}

                  <Select value={row.stage} onValueChange={(value) => move(row.id, value)}>
                    <SelectTrigger className="h-8 w-auto min-w-[10rem] text-[0.8125rem]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STAGE_ORDER.map((stage) => (
                        <SelectItem key={stage} value={stage}>
                          {STAGE_LABEL[stage]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <button
                    type="button"
                    onClick={() => remove(row.id)}
                    className="ml-auto inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label={`Remove ${row.name}`}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
