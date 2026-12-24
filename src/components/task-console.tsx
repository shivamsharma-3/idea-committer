'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ProofType, type TaskStatus, type ProofKind } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import {
  HelpCircle,
  SlidersHorizontal,
  Forward,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  Link2,
  ImageIcon,
  FileText,
  Video,
  CircleAlert,
} from 'lucide-react';

export type TaskConsoleProps = {
  taskId: string;
  dayNumber: number;
  status: TaskStatus;
  proofKind: ProofKind;
  paused: boolean;
  lastReview: string | null;
  previousContent: string | null;
  previousType: ProofType | null;
  next: { day: number; title: string; opens: string | null } | null;
  minWords: number;
  resubmissionsLeft: number;
  skipsUsed: number;
  maxSkips: number;
  /** Set once a dispute is recorded, so proof is judged against it. */
  userApproach: string | null;
  priorHelp: Array<{ askedAt: string; block: string; help: string }>;
  /** Questions already asked about this day, and what they were told. */
  priorQuestions: Array<{ askedAt: string; question: string; answer: string; verdict: string }>;
  /** False once this day has been moved as often as it may be. */
  canDefer: boolean;
};

type Panel = 'none' | 'stuck' | 'skip' | 'dispute' | 'question' | 'request_attempts';

type Verdict = {
  checks: { outcome: 'pass' | 'fail' | 'inconclusive'; detail: string }[];
  verdict: string;
  consequence: 'complete' | 'resubmit' | 'missed' | 'clarify';
  note: string;
  resubmissionsLeft: number;
};

const PROOF_TYPES = [
  { value: ProofType.URL, label: 'Link', icon: Link2, hint: 'Paste the full link to your work.' },
  {
    value: ProofType.TEXT,
    label: 'Written',
    icon: FileText,
    hint: 'Describe the result and include specific evidence.',
  },
  {
    value: ProofType.SCREENSHOT,
    label: 'Screenshot',
    icon: ImageIcon,
    hint: 'Paste a shareable image link.',
  },
  {
    value: ProofType.RECORDING,
    label: 'Recording',
    icon: Video,
    hint: 'Paste a link to a video the reviewer can play.',
  },
];

function validLink(text: string) {
  try {
    const url = new URL(text);
    return /^https?:\/\//i.test(text) && !/\s/.test(text) && !!url.hostname;
  } catch {
    return false;
  }
}

export function TaskConsole(props: TaskConsoleProps) {
  const router = useRouter();
  const [panel, setPanel] = React.useState<Panel>('none');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [paused, setPaused] = React.useState<string | null>(null);

  const suggested =
    props.proofKind === 'VIDEO'
      ? ProofType.RECORDING
      : props.minWords || props.proofKind === 'HUMAN' || props.proofKind === 'DOCUMENT'
        ? ProofType.TEXT
        : ProofType.URL;
  const [proofType, setProofType] = React.useState<ProofType>(props.previousType ?? suggested);
  // Drafts stay in memory and belong to a single proof type on this task.
  const [drafts, setDrafts] = React.useState<Partial<Record<ProofType, string>>>(() =>
    props.previousType && props.previousContent
      ? { [props.previousType]: props.previousContent }
      : {},
  );
  const content = drafts[proofType] ?? '';
  const trimmed = content.trim();
  const written = proofType === ProofType.TEXT;
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const short = written && words < props.minWords;
  const invalid = !written && !!trimmed && !validLink(trimmed);
  const [checking, setChecking] = React.useState(false);
  const [verdict, setVerdict] = React.useState<Verdict | null>(null);

  const [overrideResubmissionsLeft, setOverrideResubmissionsLeft] = React.useState<number | null>(
    null,
  );
  const [requestReason, setRequestReason] = React.useState('');
  const [requestSuccess, setRequestSuccess] = React.useState<string | null>(null);

  const [block, setBlock] = React.useState('');
  const [help, setHelp] = React.useState<string | null>(null);

  const [skipReason, setSkipReason] = React.useState('');
  const [skipResult, setSkipResult] = React.useState<{
    decision: string;
    note: string;
    microTask: string | null;
  } | null>(null);

  const [question, setQuestion] = React.useState('');
  const [questionResult, setQuestionResult] = React.useState<{
    verdict: string;
    answer: string;
    offers: { override: boolean; defer: boolean };
    unlocks: Array<{ dayNumber: number; title: string }>;
  } | null>(null);

  const [deferred, setDeferred] = React.useState<{
    movedTo: number;
    swappedWith: { dayNumber: number; title: string };
  } | null>(null);

  const [approach, setApproach] = React.useState('');
  const [disputeResult, setDisputeResult] = React.useState<{
    decision: string;
    explanation: string;
  } | null>(null);

  const resubmissionsLeft =
    overrideResubmissionsLeft ?? verdict?.resubmissionsLeft ?? props.resubmissionsLeft;
  const complete = props.status === 'COMPLETED' || verdict?.consequence === 'complete';
  const missed = props.status === 'MISSED' || verdict?.consequence === 'missed';
  const skipped = props.status === 'OVERRIDDEN' || skipResult?.decision === 'APPROVED';
  const review = requestSuccess ? null : (verdict?.note ?? props.lastReview);
  const results = !!verdict?.checks?.length && (
    <ul className="mt-3 space-y-1.5 text-[.8125rem] leading-relaxed">
      {verdict.checks.map((check, i) => (
        <li key={i}>
          <span className="font-medium">
            {check.outcome === 'pass'
              ? 'Passed'
              : check.outcome === 'fail'
                ? 'Needs work'
                : 'Unconfirmed'}
          </span>{' '}
          · {check.detail}
        </li>
      ))}
    </ul>
  );

  const receipt = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (verdict || deferred || skipResult || paused) receipt.current?.focus();
  }, [verdict, deferred, skipResult, paused]);

  async function requestMoreAttempts(reason?: string) {
    const res = await post<{ ok: boolean; resubmissionsLeft: number; message: string }>(
      `/api/l2/task/${props.taskId}/request-resubmissions`,
      { reason: reason?.trim() || undefined },
    );
    if (res?.ok) {
      setOverrideResubmissionsLeft(res.resubmissionsLeft);
      setError(null);
      setRequestSuccess(res.message);
      setPanel('none');
      setVerdict(null);
      router.refresh();
    }
  }

  async function post<T>(path: string, body: unknown): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;

      if (data && data.paused === true) {
        setPaused(String(data.message ?? ''));
        return null;
      }
      if (!res.ok) {
        setError(String(data?.message ?? 'That did not go through.'));
        return null;
      }
      return data as T;
    } catch {
      setError('Connection lost. Check your sprint before trying again.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  // The crisis path replaces the console entirely. Nothing else on this screen
  // matters once someone has said what triggers it.
  if (paused !== null) {
    return (
      <div
        ref={receipt}
        tabIndex={-1}
        role="status"
        className="rounded-xl border border-primary/40 bg-primary/[0.04] p-6"
      >
        <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed">{paused}</p>
        <p className="mt-5 text-[0.875rem] text-muted-foreground">
          Your sprint is paused. Nothing is lost and nothing counts against you.
        </p>
      </div>
    );
  }

  if (complete || missed || skipped || deferred || props.paused) {
    return (
      <div
        ref={receipt}
        tabIndex={-1}
        role="status"
        className="scroll-mt-20 rounded-2xl border bg-card p-6 shadow-sm focus-visible:ring-0 focus-visible:ring-offset-0"
      >
        {complete && <CheckCircle2 className="mb-4 size-9 text-primary" />}
        <h2 className="display text-3xl">
          {complete
            ? `Day ${props.dayNumber} complete`
            : skipped
              ? 'Day skipped'
              : missed
                ? 'Day missed'
                : deferred
                  ? 'Task moved'
                  : 'Sprint paused'}
        </h2>
        {deferred ? (
          <p className="mt-3 text-sm leading-relaxed">
            Moved to day {deferred.movedTo}. Your new task is “{deferred.swappedWith.title}”.
          </p>
        ) : (
          <>
            {review && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{review}</p>}
            {results}
            {complete && (trimmed || props.previousContent) && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-medium text-primary">
                  View submitted proof
                </summary>
                <p className="mt-3 whitespace-pre-wrap break-words leading-relaxed">
                  {trimmed || props.previousContent}
                </p>
              </details>
            )}
            <div className="mt-5 border-t pt-5 text-sm leading-relaxed text-muted-foreground">
              {props.paused ? (
                'Resume your sprint from the dashboard to continue.'
              ) : skipped ? (
                (skipResult?.note ??
                'This day was skipped. Check the updated dates on your dashboard.')
              ) : props.next ? (
                <>
                  <p className="eyebrow">Next · Day {props.next.day}</p>
                  <p className="mt-2 font-medium text-foreground">{props.next.title}</p>
                  {props.next.opens && <p className="mt-1">Scheduled for {props.next.opens}</p>}
                </>
              ) : (
                'This was the final day. Your sprint summary will appear on the dashboard after the next update.'
              )}
            </div>
          </>
        )}
        <Button asChild className="mt-6 w-full">
          <a href={deferred ? `/sprint/day/${props.dayNumber}` : '/dashboard'}>
            {deferred ? 'Open the new task' : 'Back to my sprint'} <ArrowRight data-arrow />
          </a>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <section className="rounded-2xl border bg-card p-5 shadow-md sm:p-6">
        <h2 className="display text-[1.75rem]">Your proof</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Share a link or write a note. Your proof stays private.
        </p>
        {review && (
          <div
            ref={receipt}
            tabIndex={-1}
            role="status"
            className="mt-4 scroll-mt-20 rounded-xl border border-ochre/30 bg-ochre/[.07] p-4 text-sm leading-relaxed"
          >
            <h3 className="flex items-center gap-2 font-medium">
              <CircleAlert className="size-4 shrink-0" />
              {verdict?.consequence === 'clarify' ? 'More detail needed' : 'Review feedback'}
            </h3>
            <p className="mt-2 whitespace-pre-line">{review}</p>
            {results}
          </div>
        )}
        <div role="group" aria-label="Proof format" className="mt-5 grid grid-cols-2 gap-2">
          {PROOF_TYPES.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              disabled={busy}
              aria-pressed={proofType === value}
              onClick={() => {
                setProofType(value);
                setError(null);
              }}
              className={cn(
                'flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-1 text-[.8125rem]',
                proofType === value
                  ? 'border-primary bg-primary/[.08] font-medium text-primary'
                  : 'text-muted-foreground hover:border-primary/60',
              )}
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
        <div className="mt-5">
          <Label htmlFor="proof-content" className="mb-2 block">
            {written ? 'What did you finish?' : 'Shareable URL'}
          </Label>
          {written ? (
            <Textarea
              id="proof-content"
              aria-describedby="proof-hint"
              rows={5}
              maxLength={10000}
              className="resize-y text-base"
              disabled={busy}
              value={content}
              onChange={(event) => setDrafts({ ...drafts, [proofType]: event.target.value })}
              placeholder="I finished… The result was…"
            />
          ) : (
            <Input
              id="proof-content"
              type="url"
              inputMode="url"
              maxLength={10000}
              aria-describedby="proof-hint"
              aria-invalid={invalid}
              className="text-base"
              disabled={busy}
              value={content}
              onChange={(event) => setDrafts({ ...drafts, [proofType]: event.target.value })}
              placeholder="https://"
            />
          )}
          <div id="proof-hint" className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {invalid ? (
              <p className="text-destructive">Enter a complete http:// or https:// link.</p>
            ) : (
              PROOF_TYPES.find((p) => p.value === proofType)?.hint
            )}
            {written && (
              <p className="mt-2 flex justify-between gap-2">
                <span>
                  {words} {words === 1 ? 'word' : 'words'}
                  {short
                    ? ` · ${props.minWords - words} more needed`
                    : props.minWords > 0 && ' · Minimum met'}
                </span>
                <span>{content.length}/10,000</span>
              </p>
            )}
          </div>
        </div>
        {requestSuccess && (
          <p role="status" className="mt-4 text-sm text-primary">
            {requestSuccess}
          </p>
        )}
        {error && panel === 'none' && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          className="mt-5 w-full"
          size="lg"
          disabled={busy || !trimmed || invalid || short}
          onClick={async () => {
            setPanel('none');
            setRequestSuccess(null);
            setChecking(true);
            const result = await post<Verdict>(`/api/l2/task/${props.taskId}/proof`, {
              proofType,
              content: trimmed,
              storageUrl: null,
            });
            setChecking(false);
            if (result) {
              setOverrideResubmissionsLeft(null);
              setVerdict(result);
              if (result.consequence === 'complete' || result.consequence === 'missed')
                router.refresh();
            }
          }}
        >
          {checking ? 'Checking…' : 'Submit proof'} <ArrowRight data-arrow />
        </Button>
        <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
          {resubmissionsLeft === 0
            ? 'Out of retries? Request more attempts below.'
            : `${resubmissionsLeft} ${resubmissionsLeft === 1 ? 'retry' : 'retries'} available`}
        </p>
        <button
          type="button"
          disabled={busy}
          aria-expanded={panel === 'stuck'}
          onClick={() => {
            setError(null);
            setPanel(panel === 'stuck' ? 'none' : 'stuck');
          }}
          className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 border-t pt-3 text-sm font-medium text-primary hover:underline"
        >
          <HelpCircle className="size-4" />
          I’m stuck
        </button>
      </section>

      {/* ---- Stuck --------------------------------------------------------- */}
      {panel === 'stuck' && (
        <section className="mt-4 rounded-xl border bg-card p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">What is actually in the way?</h3>
          <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
            The more specific you are, the more specific the answer. This does not cost you anything
            and the day stays open.
          </p>
          <Textarea
            rows={4}
            className="mt-4"
            aria-label="What is blocking you?"
            maxLength={2000}
            value={block}
            onChange={(e) => setBlock(e.target.value)}
            placeholder="I cannot work out how to…"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {block.trim().length < 15
              ? `At least 15 characters · ${15 - block.trim().length} to go`
              : 'Minimum met'}
          </p>
          <Button
            className="mt-4"
            disabled={busy || block.trim().length < 15}
            onClick={async () => {
              const result = await post<{ help: string }>(`/api/l2/task/${props.taskId}/stuck`, {
                blockDescription: block.trim(),
              });
              if (result) setHelp(result.help);
            }}
          >
            {busy ? 'Thinking…' : 'Get unstuck'}
          </Button>

          {help && (
            <div className="mt-5 whitespace-pre-line rounded-lg bg-muted/60 p-4 text-[0.9375rem] leading-relaxed">
              {help}
            </div>
          )}

          {props.priorHelp.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-[0.8125rem] text-muted-foreground">
                Earlier answers on this task ({props.priorHelp.length})
              </summary>
              <div className="mt-3 space-y-4">
                {props.priorHelp.map((entry, index) => (
                  <div key={index} className="border-l-2 pl-4">
                    <p className="text-[0.8125rem] text-muted-foreground">{entry.block}</p>
                    <p className="mt-1.5 whitespace-pre-line text-[0.875rem] leading-relaxed">
                      {entry.help}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      <div className="mt-5">
        <h3 className="mb-2 text-sm font-medium">Other options</h3>
        <div className="divide-y rounded-xl border bg-card px-4">
          {(
            [
              ['question', 'Why this task?', HelpCircle],
              ['dispute', 'Suggest another approach', SlidersHorizontal],
              [
                'skip',
                `Request a skip (${Math.max(0, props.maxSkips - props.skipsUsed)} left)`,
                Forward,
              ],
              ['request_attempts', 'Request more attempts', RotateCcw],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              type="button"
              key={key}
              disabled={busy}
              aria-expanded={panel === key}
              onClick={() => {
                setError(null);
                setPanel(panel === key ? 'none' : key);
              }}
              className={cn(
                'flex min-h-12 w-full items-center gap-3 text-left text-sm hover:text-primary',
                panel === key ? 'font-semibold text-primary' : 'text-muted-foreground',
              )}
            >
              <Icon className="size-4 shrink-0" />
              {label}
              <span aria-hidden className="ml-auto text-lg">
                {panel === key ? '−' : '+'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ---- Request Attempts ----------------------------------------------- */}
      {panel === 'request_attempts' && (
        <section className="mt-4 rounded-xl border bg-card p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">Need more submission attempts?</h3>
          <p className="mt-1.5 max-w-[54ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            If you submitted the wrong link or ran into an unexpected check issue, you can request
            extra attempts without penalty. The day stays open until its deadline.
          </p>
          <Textarea
            rows={3}
            className="mt-4"
            aria-label="Reason for extra attempts"
            maxLength={1000}
            value={requestReason}
            onChange={(e) => setRequestReason(e.target.value)}
            placeholder="What happened? (optional)"
          />
          <div className="mt-4 flex items-center gap-3">
            <Button disabled={busy} onClick={() => requestMoreAttempts(requestReason)}>
              {busy ? 'Requesting…' : 'Send request'}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setPanel('none')}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {/* ---- Question ------------------------------------------------------- */}
      {panel === 'question' && (
        <section className="mt-4 rounded-xl border bg-card p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">Ask about this day</h3>
          <p className="mt-1.5 max-w-[54ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            Ask how this task helps your project or whether a different approach would work.
          </p>

          {props.priorQuestions.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-[0.875rem] text-muted-foreground hover:text-foreground">
                {props.priorQuestions.length} already asked about this day
              </summary>
              <div className="mt-3 space-y-3">
                {props.priorQuestions.map((entry) => (
                  <div key={entry.askedAt} className="rounded-lg bg-muted/60 p-3">
                    <p className="text-[0.875rem] font-medium">{entry.question}</p>
                    <p className="mt-1.5 text-[0.875rem] leading-relaxed text-muted-foreground">
                      {entry.answer}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          )}

          <Textarea
            rows={3}
            className="mt-4"
            aria-label="Your question"
            maxLength={600}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Why does this need doing before…"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {question.trim().length < 8
              ? `At least 8 characters · ${8 - question.trim().length} to go`
              : 'Minimum met'}
          </p>
          <Button
            className="mt-4"
            variant="outline"
            disabled={busy || question.trim().length < 8}
            onClick={async () => {
              const result = await post<typeof questionResult>(
                `/api/l2/task/${props.taskId}/question`,
                { question: question.trim() },
              );
              if (result) setQuestionResult(result);
            }}
          >
            {busy ? 'Reading the plan…' : 'Ask'}
          </Button>

          {questionResult && (
            <div className="mt-5 rounded-lg bg-muted/60 p-4">
              <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
                {questionResult.verdict === 'STANDS' && 'This one is load-bearing'}
                {questionResult.verdict === 'NEGOTIABLE' &&
                  'The outcome matters, the method does not'}
                {questionResult.verdict === 'MOVEABLE' && 'Nothing needs this yet'}
                {questionResult.verdict === 'DROP' && 'Fair, this is not worth your day'}
              </p>
              <p className="mt-2 text-[0.9375rem] leading-relaxed">{questionResult.answer}</p>

              {questionResult.unlocks.length > 0 && (
                <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
                  Later days that need this one:{' '}
                  {questionResult.unlocks
                    .map((row) => `Day ${row.dayNumber} (${row.title})`)
                    .join(', ')}
                  .
                </p>
              )}

              {/*
                The verdict decides which door is offered, and the server sends
                that decision rather than the UI re-deriving it. Two copies of
                the same policy is how they end up disagreeing.
              */}
              <div className="mt-4 flex flex-wrap gap-3">
                {questionResult.offers.override && (
                  <Button size="sm" variant="outline" onClick={() => setPanel('dispute')}>
                    Do it my way instead
                  </Button>
                )}
                {questionResult.offers.defer && props.canDefer && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      const result = await post<{
                        movedTo: number;
                        swappedWith: { dayNumber: number; title: string };
                      }>(`/api/l2/task/${props.taskId}/defer`, {});
                      if (result) {
                        setDeferred(result);
                      }
                    }}
                  >
                    Move it later
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ---- Dispute -------------------------------------------------------- */}
      {panel === 'dispute' && (
        <section className="mt-4 rounded-xl border bg-card p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">How would you rather do it?</h3>
          <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
            You do not need permission. Saying so just means your proof gets judged against your
            approach instead of ours.
          </p>
          {props.userApproach && (
            <p className="mt-3 rounded-lg bg-muted/60 p-3 text-[0.875rem]">
              Currently recorded: {props.userApproach}
            </p>
          )}
          <Textarea
            rows={3}
            className="mt-4"
            aria-label="Your approach"
            maxLength={2000}
            value={approach}
            onChange={(e) => setApproach(e.target.value)}
            placeholder="Instead of the suggested tool I want to…"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {approach.trim().length < 20
              ? `At least 20 characters · ${20 - approach.trim().length} to go`
              : 'Minimum met'}
          </p>
          <Button
            className="mt-4"
            variant="outline"
            disabled={busy || approach.trim().length < 20}
            onClick={async () => {
              const result = await post<{ decision: string; explanation: string }>(
                `/api/l2/task/${props.taskId}/dispute`,
                { argument: approach.trim() },
              );
              if (result) setDisputeResult(result);
            }}
          >
            {busy ? 'Comparing…' : 'Record my approach'}
          </Button>

          {disputeResult && (
            <div className="mt-5 rounded-lg bg-muted/60 p-4">
              <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
                {disputeResult.decision === 'USER_BETTER' && 'Your call is good'}
                {disputeResult.decision === 'RECOMMENDED_BETTER' && 'Worth knowing'}
                {disputeResult.decision === 'USER_BAD' && 'This will not produce the deliverable'}
              </p>
              <p className="mt-2 text-[0.9375rem] leading-relaxed">{disputeResult.explanation}</p>
              <p className="mt-3 text-[0.8125rem] text-muted-foreground">
                Recorded either way. Your proof is now judged against your approach.
              </p>
            </div>
          )}
        </section>
      )}

      {/* ---- Skip ----------------------------------------------------------- */}
      {panel === 'skip' && (
        <section className="mt-4 rounded-xl border bg-card p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">What happened?</h3>
          <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
            An approved skip marks this day as skipped and reschedules the remaining tasks. Share
            only what you’re comfortable sharing.
          </p>
          <Textarea
            rows={3}
            className="mt-4"
            aria-label="Reason for the skip"
            maxLength={1000}
            value={skipReason}
            onChange={(e) => setSkipReason(e.target.value)}
            placeholder="Today I…"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {skipReason.trim().length < 15
              ? `At least 15 characters · ${15 - skipReason.trim().length} to go`
              : 'Minimum met'}
          </p>
          <Button
            className="mt-4"
            variant="outline"
            disabled={busy || skipReason.trim().length < 15}
            onClick={async () => {
              const result = await post<{
                decision: string;
                note: string;
                microTask: string | null;
              }>(`/api/l2/task/${props.taskId}/skip`, { reason: skipReason.trim() });
              if (result) {
                setSkipResult(result);
                if (result.decision === 'APPROVED') router.refresh();
              }
            }}
          >
            {busy ? 'Reading…' : 'Request a skip'}
          </Button>

          {skipResult && (
            <div className="mt-5 rounded-lg bg-muted/60 p-4">
              <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
                {skipResult.decision === 'APPROVED' && 'Approved'}
                {skipResult.decision === 'CONDITIONAL' && 'A smaller version instead'}
                {skipResult.decision === 'REJECTED' && 'Not this time'}
              </p>
              <p className="mt-2 text-[0.9375rem] leading-relaxed">{skipResult.note}</p>
              {skipResult.microTask && (
                <p className="mt-3 rounded-lg border-l-2 border-primary bg-background p-3 text-[0.9375rem] leading-relaxed">
                  {skipResult.microTask}
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {error && panel !== 'none' && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
