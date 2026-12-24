'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Person = { id: string; name: string; note: string | null; stage: string };
const modes = ['First message', 'Follow-up', 'After a reply'] as const;
function suggested(person?: Person) {
  if (!person || person.stage === 'FOUND') return 0;
  return person.stage === 'CONTACTED' ? 1 : 2;
}

export function DraftEditor({
  people,
  selected,
  problem,
  product,
  audience,
}: {
  people: Person[];
  selected?: string;
  problem: string;
  product: string;
  audience: string;
}) {
  const [personId, setPersonId] = useState(selected ?? '');
  const person = people.find((row) => row.id === personId);
  const [mode, setMode] = useState(suggested(person));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const key = personId + '-' + mode;
  const hi = 'Hi ' + (person?.name.split(/\s+/)[0] || 'there') + ',';
  const templates = [
    hi +
      ' I’m learning how people handle this problem — “' +
      problem +
      '”\n\nHow did you deal with it the last time it came up?',
    hi +
      ' just checking back on my earlier question. Is this something you’re still working on? If the timing is off, I’ll leave it here.',
    hi +
      ' thanks for sharing how that works. Which part took the most effort? I can share a short example if that would help.',
  ];
  const value = drafts[key] ?? templates[mode]!;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copied. Nothing was sent.');
    } catch {
      setNotice('Select the text above and copy it manually.');
    }
  }
  return (
    <div className="mt-7 grid items-start gap-5 lg:grid-cols-[1fr_1.6fr]">
      <aside className="min-w-0 space-y-5 rounded-2xl border bg-card p-5 text-sm">
        <label className="block font-medium">
          Recipient
          <select
            className="mt-2 block h-11 w-full rounded-md border bg-background px-2"
            value={person?.id ?? ''}
            onChange={(e) => {
              setPersonId(e.target.value);
              setMode(suggested(people.find((row) => row.id === e.target.value)));
              setNotice('');
            }}
          >
            <option value="">General draft</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {person && (
          <div>
            <h2 className="eyebrow">Your notes</h2>
            <p className="mt-2 whitespace-pre-line">{person.note || 'No notes yet.'}</p>
            <p className="mt-2 text-xs text-muted-foreground">Notes stay outside the message.</p>
          </div>
        )}
        <div>
          <h2 className="eyebrow">Campaign</h2>
          <p className="mt-2">{product}</p>
          <p className="mt-2 text-muted-foreground">{audience}</p>
        </div>
        <Link className="link inline-block" href="/get-users/people">
          Manage people
        </Link>
      </aside>
      <section className="min-w-0 rounded-2xl border bg-card p-5 sm:p-7">
        <div className="flex flex-wrap gap-2">
          {modes.map((name, i) => (
            <button
              key={name}
              className="rounded-lg border px-3 py-2 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
              aria-pressed={mode === i}
              onClick={() => {
                setMode(i);
                setNotice('');
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <label className="mt-6 block text-sm font-medium">
          Your message
          <textarea
            className="mt-2 block w-full rounded-xl border bg-background p-4 text-base font-normal leading-relaxed"
            rows={7}
            maxLength={3000}
            value={value}
            onChange={(e) => {
              setDrafts({ ...drafts, [key]: e.target.value });
              setNotice('');
            }}
          />
        </label>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {mode === 1
            ? 'Check for a reply first. Respect a decline and avoid repeated follow-ups.'
            : 'Add a detail from their own words and ask one question.'}{' '}
          Drafts last until you leave this page.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button disabled={!value.trim()} onClick={copy}>
            <Copy />
            Copy message
          </Button>
          <Button
            variant="quiet"
            disabled={value === templates[mode]}
            onClick={() => {
              setDrafts({ ...drafts, [key]: templates[mode]! });
              setNotice('');
            }}
          >
            Reset draft
          </Button>
        </div>
        <p role="status" className="mt-3 text-sm text-primary">
          {notice}
        </p>
      </section>
    </div>
  );
}
