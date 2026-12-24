'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { getNotifications } from '@/lib/notifications';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CircleCheck,
  Clock3,
  Users,
  Inbox,
} from 'lucide-react';
import { CheckCheck, Mail, Moon, AlarmClock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMinuteLabel } from '@/lib/time';

type Snapshot = Awaited<ReturnType<typeof getNotifications>>;
type Controls = ReturnType<typeof useSave>;

function useSave(initial: Snapshot) {
  const [snapshot, setSnapshot] = useState(initial);
  const [pending, setPending] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function save(data: { action: string; [key: string]: unknown }) {
    if (pending) return;
    setError('');
    setMessage('');
    setPending(true);
    setReading(data.action === 'read');
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        setError(
          response.status === 401 ? 'Sign in again to save changes.' : 'Couldn’t save. Try again.',
        );
        return;
      }
      setSnapshot(await response.json());
      setMessage('Saved');
    } catch {
      setError('Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }
  return { pending, error, save, message, reading, snapshot };
}

function MarkRead({
  through,
  count,
  controls,
}: {
  through: string;
  count: number;
  controls: Controls;
}) {
  const { pending, error, save, reading } = controls;
  return (
    <div className="text-sm">
      {count > 0 ? (
        <button
          type="button"
          className="flex min-h-10 items-center gap-2 font-medium text-primary hover:underline"
          disabled={pending}
          onClick={() => save({ action: 'read', through })}
        >
          <CheckCheck className="size-4" />
          {pending && reading ? 'Saving…' : 'Mark all as read'}
        </button>
      ) : (
        <span role="status" className="inline-flex items-center gap-2 text-muted-foreground">
          <CheckCheck className="size-4" />
          All caught up
        </span>
      )}
      {error && reading && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type Options = { daily: boolean; recovery: boolean; updates: boolean };
const kinds = [
  ['daily', 'Daily tasks', 'The task, proof to submit and deadline.'],
  [
    'recovery',
    'Recovery & review',
    'A smaller first step after missed days and a notice when your plan needs review.',
  ],
  ['updates', 'Product updates', 'News about Off Paper.'],
] as const;

function EmailControls({
  options,
  minute,
  zone,
  muted,
  schedule,
  controls,
}: {
  controls: Controls;
  options: Options;
  minute: number | null;
  zone: string;
  muted: string | null;
  schedule: string;
}) {
  const { pending, error, save, message, reading } = controls;
  const slots = Array.from({ length: 30 }, (_, i) => 420 + i * 30);
  if (minute !== null && !slots.includes(minute)) slots.push(minute);
  return (
    <section
      id="email"
      className="scroll-mt-24 rounded-2xl border bg-card p-5 shadow-soft sm:p-6"
      aria-labelledby="email-title"
    >
      <div className="flex items-center gap-2">
        <Mail className="size-5 text-primary" aria-hidden />
        <h2 id="email-title" className="text-lg font-semibold">
          Email preferences
        </h2>
        <span role="status" className="ml-auto text-xs text-primary">
          {!reading && (pending ? 'Saving…' : message)}
        </span>
      </div>
      {error && !reading && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-2 divide-y">
        {kinds.map(([key, label, description]) => (
          <button
            key={key}
            type="button"
            role="switch"
            aria-label={label}
            aria-checked={options[key]}
            aria-describedby={key + '-description'}
            disabled={pending}
            onClick={() => save({ action: 'settings', [key]: !options[key] })}
            className="group flex w-full items-start justify-between gap-4 py-4 text-left disabled:opacity-70"
          >
            <span>
              <span className="block text-sm font-semibold">{label}</span>
              <span
                id={key + '-description'}
                className="mt-1 block text-[.8125rem] leading-5 text-muted-foreground"
              >
                {description}
              </span>
            </span>
            <span
              aria-hidden
              className="w-10 shrink-0 rounded-full bg-muted-foreground/50 p-[3px] group-aria-checked:bg-primary"
            >
              <span className="block size-4 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-[18px] motion-reduce:transition-none" />
            </span>
          </button>
        ))}
      </div>
      <div className="border-t pt-4">
        <label htmlFor="delivery-time" className="block text-sm font-semibold">
          Task email time
        </label>
        <select
          id="delivery-time"
          className="mt-2 h-11 w-full rounded-lg border bg-background px-3 text-sm"
          disabled={pending || (!options.daily && !options.recovery)}
          value={minute ?? ''}
          onChange={(e) =>
            save({
              action: 'settings',
              minute: e.target.value === '' ? null : Number(e.target.value),
            })
          }
        >
          <option value="">When the task opens</option>
          {slots.map((m) => (
            <option key={m} value={m}>
              {formatMinuteLabel(m)}
            </option>
          ))}
        </select>
        <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <Moon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="break-words">
            Quiet hours 10 pm – 7 am · {zone.replaceAll('_', ' ')}
          </span>
        </p>
        {minute !== null && (
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Emails use the first selected time after a task opens, which may be the next morning.
          </p>
        )}
      </div>
      <div className="mt-5 rounded-xl bg-primary/10 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <AlarmClock className="size-4" />
          {muted ? 'Reminders snoozed' : 'Snooze reminders'}
        </p>
        <p className="mt-1 text-[.8125rem] leading-5">
          {muted ? 'Until ' + muted + '. ' : ''}This silences task, recovery and review emails.
          Deadlines stay the same.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(muted ? [0] : [24, 72]).map((hours) => (
            <Button
              key={hours}
              variant="outline"
              className="bg-card px-3 text-xs"
              disabled={pending || (!muted && !options.daily && !options.recovery)}
              onClick={() => save({ action: 'snooze', hours })}
            >
              {hours ? hours + ' hours' : 'End snooze'}
            </Button>
          ))}
        </div>
      </div>
      {!muted && <p className="mt-4 text-[.8125rem] font-medium leading-5">{schedule}</p>}
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        Sign-in links and sprint confirmations stay on. These settings apply to future sprints too.
      </p>
    </section>
  );
}

export function NotificationCenter({ initial }: { initial: Snapshot }) {
  const controls = useSave(initial);
  const { focus, recent, unread, through, options, muted, minute, zone, schedule } =
    controls.snapshot;
  return (
    <div className="mx-auto w-full max-w-[68rem] px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex items-center justify-between text-sm text-primary">
        <Link
          className="inline-flex min-h-10 items-center gap-1.5 hover:underline"
          href="/dashboard"
        >
          <ArrowLeft className="size-4" />
          My sprint
        </Link>
        <a className="inline-flex items-center gap-1.5 hover:underline lg:hidden" href="#email">
          <Mail className="size-4" />
          Email settings
        </a>
      </div>
      <header className="mb-7 mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="display text-[clamp(2rem,6vw,3.25rem)] leading-tight">Notifications</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {unread ? unread + ' unread · ' : ''}Private to your account.
          </p>
        </div>
        <MarkRead through={through} count={unread} controls={controls} />
      </header>
      <div className="grid items-start gap-7 lg:grid-cols-[1.55fr_1fr] lg:gap-9">
        <div className="min-w-0">
          {focus && (
            <section className="relative isolate overflow-hidden rounded-2xl bg-[#23483f] p-6 text-[#faf8f2] sm:p-8">
              <svg
                aria-hidden
                viewBox="0 0 200 110"
                fill="none"
                className="absolute -right-2 top-1 -z-10 w-32 sm:w-48"
              >
                <path
                  d="M200 7C160 0 109 18 94 51S121 99 136 70S98 29 57 61L20 88"
                  stroke="#c0dac2"
                  opacity=".55"
                  strokeDasharray="4 5"
                />
                <path d="M36 62L61 37L72 78Z" fill="#efc887" />
                <path d="M36 62L83 14L72 78L57 59L43 70Z" fill="#f2dfb6" />
                <path d="M43 70L49 55L83 14L57 59Z" fill="#cea567" />
              </svg>
              <p className="flex items-center gap-2 text-[.6875rem] font-semibold uppercase tracking-[.16em] text-[#f6d89c]">
                {focus.unread && (
                  <span role="img" className="size-2 rounded-full bg-current" aria-label="Unread" />
                )}
                Up next
              </p>
              <h2 className="display mt-4 pr-10 text-[clamp(1.55rem,4vw,2.05rem)] leading-tight [overflow-wrap:anywhere] sm:pr-24">
                {focus.title}
              </h2>
              <p className="mt-3 max-w-[48ch] text-sm leading-6 text-white/85">{focus.detail}</p>
              <Link
                href={focus.href}
                className="mt-6 inline-flex min-h-11 items-center gap-3 rounded-lg bg-[#fffaf1] px-4 text-sm font-semibold text-[#23483f] hover:bg-white"
              >
                {focus.action}
                <ArrowRight className="size-4" />
              </Link>
            </section>
          )}
          <h2 className="mt-7 text-lg font-semibold">Recent activity</h2>
          {recent.length ? (
            <ul className="mt-2 divide-y">
              {recent.map((item) => {
                const Icon =
                  item.kind === 'people' ? Users : item.kind === 'proof' ? CircleCheck : Clock3;
                return (
                  <li key={item.title}>
                    <Link className="group flex items-center gap-3 py-5 sm:gap-4" href={item.href}>
                      <span className="self-start rounded-full bg-primary/10 p-2.5 text-primary">
                        <Icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm font-semibold text-foreground group-hover:underline">
                          {item.title}
                          {item.unread && (
                            <span
                              className="size-2 shrink-0 rounded-full bg-primary"
                              role="img"
                              aria-label="Unread"
                            />
                          )}
                        </span>
                        <span className="mt-1 block text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                          {item.detail}
                        </span>
                        <time
                          className="mt-2 block text-xs text-muted-foreground"
                          dateTime={item.at}
                        >
                          {item.time}
                        </time>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed p-6 text-center">
              <Inbox className="mx-auto mb-3 size-6 text-primary" />
              <p className="text-sm font-medium">No recent activity</p>
              <p className="mx-auto mt-2 max-w-[38ch] text-sm leading-6 text-muted-foreground">
                Proof results, missed days and Get Users follow-ups will appear here.
              </p>
              {!focus && (
                <Link className="link mt-4 inline-block text-sm" href="/dashboard">
                  Go to my sprint
                </Link>
              )}
            </div>
          )}
        </div>
        <EmailControls
          options={options}
          controls={controls}
          muted={muted}
          minute={minute}
          zone={zone}
          schedule={schedule}
        />
      </div>
    </div>
  );
}
