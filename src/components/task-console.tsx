'use client';

import * as React from 'react';
import { ProofType } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { stripMarkdown } from '@/lib/prose';
import { HelpCircle, SlidersHorizontal, Forward, RotateCcw } from 'lucide-react';

/**
 * Everything a person can do with today's task.
 *
 * The actions sit in a deliberate hierarchy. Submitting proof is the primary
 * button and always visible. "I'm stuck" sits next to it because being stuck
 * is the normal reason a day fails, and the cheapest intervention is making
 * help easier to reach than a skip. The rest are behind a disclosure -
 * available without hunting, but not offered.
 *
 * Their order in that row is the order of increasing cost, which is also the
 * order somebody should reach for them: ask why this day exists (free), move
 * it (costs nothing but the order), do it your own way (free), skip it (costs
 * one of three). Putting the cheapest answer to "this seems pointless" first
 * is the whole reason the question is answerable at all - the alternative was
 * following it anyway or burning a skip.
 *
 * Every response from the server is rendered inline rather than in a toast.
 * A proof verdict is a paragraph of reasoning the user needs to act on, and
 * toasts disappear before anyone has read them.
 */

export type TaskConsoleProps = {
  taskId: string;
  dayNumber: number;
  deliverable: string;
  resubmissionsLeft: number;
  skipsUsed: number;
  maxSkips: number;
  /** Already submitted and approved. The console becomes a receipt. */
  done: boolean;
  /** Set once a dispute is recorded, so proof is judged against it. */
  userApproach: string | null;
  stuckStyle: 'modal' | 'inline';
  priorHelp: Array<{ askedAt: string; block: string; help: string }>;
  /** Questions already asked about this day, and what they were told. */
  priorQuestions: Array<{ askedAt: string; question: string; answer: string; verdict: string }>;
  /** False once this day has been moved as often as it may be. */
  canDefer: boolean;
};

type Panel = 'none' | 'stuck' | 'skip' | 'dispute' | 'question' | 'request_attempts';

type Verdict = {
  verdict: string;
  consequence: 'complete' | 'resubmit' | 'missed' | 'clarify';
  note: string;
  resubmissionsLeft: number;
};

const PROOF_TYPES: Array<{ value: ProofType; label: string; hint: string }> = [
  { value: ProofType.URL, label: 'A link', hint: 'Anything live: the page, the repo, the post.' },
  { value: ProofType.SCREENSHOT, label: 'A screenshot', hint: 'Paste an image URL.' },
  { value: ProofType.TEXT, label: 'Written', hint: 'Describe what you did and what exists now.' },
  { value: ProofType.RECORDING, label: 'A recording', hint: 'Loom, Drive, anywhere it plays.' },
];

export function TaskConsole(props: TaskConsoleProps) {
  const [panel, setPanel] = React.useState<Panel>('none');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [paused, setPaused] = React.useState<string | null>(null);

  const [proofType, setProofType] = React.useState<ProofType>(ProofType.URL);
  const [content, setContent] = React.useState('');
  const [verdict, setVerdict] = React.useState<Verdict | null>(null);

  const [overrideResubmissionsLeft, setOverrideResubmissionsLeft] = React.useState<number | null>(null);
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

  const resubmissionsLeft = overrideResubmissionsLeft ?? verdict?.resubmissionsLeft ?? props.resubmissionsLeft;
  const complete = props.done || verdict?.consequence === 'complete';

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
      if (verdict && verdict.consequence === 'resubmit') {
        setVerdict({
          ...verdict,
          resubmissionsLeft: res.resubmissionsLeft,
        });
      }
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
      setError('The network dropped. Nothing was submitted.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  // The crisis path replaces the console entirely. Nothing else on this screen
  // matters once someone has said what triggers it.
  if (paused !== null) {
    return (
      <div className="mt-10 rounded-xl border border-primary/40 bg-primary/[0.04] p-6">
        <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed">{paused}</p>
        <p className="mt-5 text-[0.875rem] text-muted-foreground">
          Your sprint is paused. Nothing is lost and nothing counts against you.
        </p>
      </div>
    );
  }

  if (complete) {
    return (
      <div className="mt-10 rounded-xl border border-primary/40 bg-primary/[0.04] p-6">
        <p className="eyebrow text-primary">Day {props.dayNumber} done</p>
        {verdict?.note && (
          <p className="mt-3 text-[0.9375rem] leading-relaxed">{verdict.note}</p>
        )}
        <p className="mt-4 text-[0.875rem] text-muted-foreground">
          Tomorrow&rsquo;s task unlocks at your check-in time.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-10">
      {/* ---- Proof --------------------------------------------------------- */}
      <section className="rounded-xl border p-5 sm:p-6">
        <h2 className="display text-[1.25rem]">Show it happened.</h2>
        <p className="mt-2 text-[0.875rem] leading-relaxed text-muted-foreground">
          Graded against one thing only: <span className="text-foreground">{stripMarkdown(props.deliverable)}</span>
        </p>

        <div className="mt-5 flex flex-wrap gap-1.5">
          {PROOF_TYPES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={proofType === option.value}
              onClick={() => setProofType(option.value)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-[0.8125rem] transition-colors',
                proofType === option.value
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:border-input',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <Label htmlFor="proof" className="sr-only">
            Your proof
          </Label>
          {proofType === ProofType.TEXT ? (
            <Textarea
              id="proof"
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="What did you actually do, and what exists now that did not this morning?"
            />
          ) : (
            <Input
              id="proof"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="https://"
            />
          )}
          <p className="mt-2 text-[0.8125rem] text-muted-foreground">
            {PROOF_TYPES.find((p) => p.value === proofType)?.hint}
          </p>
        </div>

        {verdict && verdict.consequence !== 'complete' && (
          <div
            role="alert"
            className={cn(
              'mt-5 rounded-lg border-l-2 p-4',
              verdict.consequence === 'missed'
                ? 'border-destructive bg-destructive/[0.05]'
                : 'border-primary bg-muted/50',
            )}
          >
            <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
              {verdict.consequence === 'resubmit' && 'Not quite'}
              {verdict.consequence === 'missed' && 'That was a different task'}
              {verdict.consequence === 'clarify' && 'Needs a second look'}
            </p>
            <p className="mt-2 text-[0.9375rem] leading-relaxed">{verdict.note}</p>
            {verdict.consequence === 'resubmit' && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.8125rem] text-muted-foreground">
                <p>
                  {resubmissionsLeft > 0
                    ? `${resubmissionsLeft} ${resubmissionsLeft === 1 ? 'resubmission' : 'resubmissions'} left. The day is still open.`
                    : 'No resubmissions left, but the day stays open until its deadline.'}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => requestMoreAttempts()}
                  className="font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
                >
                  Request more attempts
                </button>
              </div>
            )}
          </div>
        )}

        {requestSuccess && (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/[0.08] p-3 text-[0.875rem] text-foreground"
          >
            <span>{requestSuccess}</span>
            <button
              type="button"
              onClick={() => setRequestSuccess(null)}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.05] p-3 text-[0.875rem] text-destructive"
          >
            <span>{error}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => requestMoreAttempts()}
              className="text-xs font-semibold text-primary underline underline-offset-2 hover:opacity-80 cursor-pointer disabled:opacity-50"
            >
              Request more attempts
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            disabled={busy || content.trim().length === 0}
            onClick={async () => {
              const result = await post<Verdict>(`/api/l2/task/${props.taskId}/proof`, {
                proofType,
                content: content.trim(),
                storageUrl: null,
              });
              if (result) setVerdict(result);
            }}
          >
            {busy ? 'Checking…' : 'Submit proof'}
          </Button>

          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setPanel(panel === 'stuck' ? 'none' : 'stuck')}
          >
            I&rsquo;m stuck
          </Button>
        </div>
      </section>

      {/* ---- Stuck --------------------------------------------------------- */}
      {panel === 'stuck' && (
        <section className="mt-4 rounded-xl border p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">What is actually in the way?</h3>
          <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
            The more specific you are, the more specific the answer. This does not cost you
            anything and the day stays open.
          </p>
          <Textarea
            rows={4}
            className="mt-4"
            value={block}
            onChange={(e) => setBlock(e.target.value)}
            placeholder="I cannot work out how to…"
          />
          <Button
            className="mt-4"
            disabled={busy || block.trim().length < 15}
            onClick={async () => {
              const result = await post<{ help: string }>(
                `/api/l2/task/${props.taskId}/stuck`,
                { blockDescription: block.trim() },
              );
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

      {/* ---- The quieter options ------------------------------------------- */}
      <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-border/60 pt-6">
        <button
          type="button"
          onClick={() => setPanel(panel === 'question' ? 'none' : 'question')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-mono font-medium transition-all shadow-2xs cursor-pointer',
            panel === 'question'
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-border/80 bg-card text-muted-foreground hover:border-input hover:bg-muted/40 hover:text-foreground',
          )}
        >
          <HelpCircle className="size-3.5 opacity-70" />
          Why am I doing this?
        </button>
        <button
          type="button"
          onClick={() => setPanel(panel === 'dispute' ? 'none' : 'dispute')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-mono font-medium transition-all shadow-2xs cursor-pointer',
            panel === 'dispute'
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-border/80 bg-card text-muted-foreground hover:border-input hover:bg-muted/40 hover:text-foreground',
          )}
        >
          <SlidersHorizontal className="size-3.5 opacity-70" />
          I want to do this differently
        </button>
        <button
          type="button"
          onClick={() => setPanel(panel === 'skip' ? 'none' : 'skip')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-mono font-medium transition-all shadow-2xs cursor-pointer',
            panel === 'skip'
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-border/80 bg-card text-muted-foreground hover:border-input hover:bg-muted/40 hover:text-foreground',
          )}
        >
          <Forward className="size-3.5 opacity-70" />
          I need to skip today ({props.maxSkips - props.skipsUsed} left)
        </button>
        <button
          type="button"
          onClick={() => setPanel(panel === 'request_attempts' ? 'none' : 'request_attempts')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-mono font-medium transition-all shadow-2xs cursor-pointer',
            panel === 'request_attempts'
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-border/80 bg-card text-muted-foreground hover:border-input hover:bg-muted/40 hover:text-foreground',
          )}
        >
          <RotateCcw className="size-3.5 opacity-70" />
          Need more attempts? ({resubmissionsLeft} left)
        </button>
      </div>

      {/* ---- Request Attempts ----------------------------------------------- */}
      {panel === 'request_attempts' && (
        <section className="mt-4 rounded-xl border p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">Need more submission attempts?</h3>
          <p className="mt-1.5 max-w-[54ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            If you submitted the wrong link or ran into an unexpected check issue, you can request extra attempts without penalty. The day stays open until its deadline.
          </p>
          <Textarea
            rows={3}
            className="mt-4"
            value={requestReason}
            onChange={(e) => setRequestReason(e.target.value)}
            placeholder="Optional: What happened? (e.g., submitted the wrong link or wrong document)"
          />
          <div className="mt-4 flex items-center gap-3">
            <Button
              disabled={busy}
              onClick={() => requestMoreAttempts(requestReason)}
            >
              {busy ? 'Granting…' : 'Grant extra attempts'}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setPanel('none')}
            >
              Cancel
            </Button>
          </div>
        </section>
      )}

      {/* ---- Question ------------------------------------------------------- */}
      {panel === 'question' && (
        <section className="mt-4 rounded-xl border p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">Ask about this day</h3>
          <p className="mt-1.5 max-w-[54ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            Why it is here, what it is for, whether it could be done another way, or whether it
            needs doing at all. The answer comes from the plan itself, what this day feeds and
            what feeds it, so it is an explanation rather than a defence.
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
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Why does this need doing before…"
          />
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
                {questionResult.verdict === 'NEGOTIABLE' && 'The outcome matters, the method does not'}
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
                      if (result) setDeferred(result);
                    }}
                  >
                    Move it later
                  </Button>
                )}
              </div>
            </div>
          )}

          {deferred && (
            <div className="mt-4 border-l-2 border-primary bg-primary/[0.05] px-4 py-3">
              <p className="text-[0.9375rem] leading-relaxed">
                Moved to day {deferred.movedTo}. Today is now &ldquo;
                {deferred.swappedWith.title}&rdquo; instead. Reload to see it.
              </p>
            </div>
          )}
        </section>
      )}

      {/* ---- Dispute -------------------------------------------------------- */}
      {panel === 'dispute' && (
        <section className="mt-4 rounded-xl border p-5 sm:p-6">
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
            value={approach}
            onChange={(e) => setApproach(e.target.value)}
            placeholder="Instead of the suggested tool I want to…"
          />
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
        <section className="mt-4 rounded-xl border p-5 sm:p-6">
          <h3 className="text-[0.9375rem] font-medium">What happened?</h3>
          <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
            Illness, family, an emergency: approved immediately, no questions and no evidence
            asked for. An approved skip moves the whole plan back a day rather than deleting the
            work.
          </p>
          <Textarea
            rows={3}
            className="mt-4"
            value={skipReason}
            onChange={(e) => setSkipReason(e.target.value)}
            placeholder="Today I…"
          />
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
              if (result) setSkipResult(result);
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
              {skipResult.decision === 'APPROVED' && (
                <Button
                  className="mt-4"
                  size="sm"
                  onClick={() => window.location.reload()}
                >
                  Reload my plan
                </Button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
