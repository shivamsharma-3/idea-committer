'use client';
import { useState } from 'react';
import { recommendation, progressSchema, type Progress } from '@/lib/sale-progress';
import type { SalesProgress } from '@prisma/client';
import Link from 'next/link';

export function SaleProgress({
  sprintId,
  initial,
  trial,
  currency = 'USD',
}: {
  sprintId: string;
  initial: SalesProgress | null;
  trial?: string;
  currency?: string;
}) {
  const [current, setCurrent] = useState<Progress>(() =>
    progressSchema.parse(
      initial
        ? {
            sprintId,
            outreach: initial.outreach,
            replies: initial.replies,
            offers: initial.offers,
            sales: initial.sales,
            currency: initial.currency,
            costs: initial.costs,
            receipts: initial.receipts,
          }
        : {
            sprintId,
            outreach: 0,
            replies: 0,
            offers: 0,
            sales: 0,
            currency,
            receipts: 0,
            costs: 0,
          },
    ),
  );
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const money = new Intl.NumberFormat('en', { style: 'currency', currency: current.currency });
  const fields = [
    ['outreach', 'People contacted'],
    ['replies', 'People who replied'],
    ['offers', 'Priced offers'],
    ['sales', 'Paid sales'],
    ['receipts', 'Money collected'],
    ['costs', 'Total costs'],
  ] as const;
  return (
    <details className="my-5 max-w-3xl rounded-xl border bg-card px-4 text-sm">
      <summary className="cursor-pointer py-4 font-medium">
        {current.sales
          ? 'Sales progress · ' +
            current.sales +
            ' paid · ' +
            money.format(current.receipts) +
            ' collected'
          : 'First sale · Track your offer'}
      </summary>
      <p className="mb-3 text-primary">{recommendation(current)}</p>
      {trial && !current.sales && <p className="mb-3 text-muted-foreground">{trial}</p>}
      <form
        onChange={() => setStatus('')}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const data = new FormData(e.currentTarget);
          const input = progressSchema.safeParse({
            sprintId,
            currency: data.get('currency'),
            ...Object.fromEntries(
              fields.map(([key]) => [
                key,
                Math.round(
                  Number(data.get(key)) * (key === 'receipts' || key === 'costs' ? 100 : 1),
                ),
              ]),
            ),
          });
          if (!input.success) return setStatus(input.error.issues[0]!.message);
          setBusy(true);
          try {
            const r = await fetch('/api/sales-progress', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(input.data),
            });
            if (!r.ok) throw Error();
            setCurrent(input.data);
            setStatus('Saved.');
          } catch {
            setStatus('Could not save. Check your connection and sign-in, then try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="mb-3 text-muted-foreground">
          Private totals for this sprint. Count payments received, not promises. Changing currency
          does not convert amounts.
        </p>
        <fieldset disabled={busy} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fields.map(([key, label]) => {
            const monetary = key === 'receipts' || key === 'costs';
            return (
              <label key={key}>
                {label}
                <input
                  name={key}
                  type="number"
                  min="0"
                  required
                  step={monetary ? '0.01' : '1'}
                  defaultValue={current[key] / (monetary ? 100 : 1)}
                  className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-2"
                />
              </label>
            );
          })}
          <label>
            Currency
            <select
              name="currency"
              defaultValue={current.currency}
              className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-2"
            >
              {progressSchema
                .innerType()
                .innerType()
                .shape.currency.options.map((c) => (
                  <option key={c}>{c}</option>
                ))}
            </select>
          </label>
        </fieldset>
        <p className="mt-3">
          Saved balance after costs · {money.format((current.receipts - current.costs) / 100)}
        </p>
        <div className="flex flex-wrap items-center gap-4 py-3">
          <button
            disabled={busy}
            className="min-h-11 rounded-lg bg-primary px-4 text-primary-foreground"
          >
            {busy ? 'Saving…' : 'Save totals'}
          </button>
          <Link href="/get-users" className="underline">
            Find customers
          </Link>
          <span role="status">{status}</span>
        </div>
      </form>
    </details>
  );
}
