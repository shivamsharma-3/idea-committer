'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { getSessionId } from '@/lib/session-id';
import type { AuthIntent } from '@/lib/auth-intent';

export function RegisterForm({
  scoreId,
  returnPath,
  intent = 'sprint',
}: {
  scoreId?: string;
  returnPath?: string;
  intent?: AuthIntent;
}) {
  const [email, setEmail] = React.useState('');
  const [consent, setConsent] = React.useState(false);
  const [status, setStatus] = React.useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = React.useState<string | null>(null);

  const confirmation = React.useRef<HTMLHeadingElement>(null);
  const emailField = React.useRef<HTMLInputElement>(null);
  const previous = React.useRef(status);
  React.useEffect(() => {
    if (status === 'sent') confirmation.current?.focus();
    if (status === 'idle' && previous.current === 'sent') emailField.current?.focus();
    previous.current = status;
  }, [status]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!email.trim() || !consent || status === 'sending') return;

    setStatus('sending');
    setError(null);

    try {
      const response = await fetch('/api/l2/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          consentToCheckins: true,
          sessionId: getSessionId(),
          scoreId,
          returnPath,
          intent,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.message ?? 'We could not send that link. Try again in a moment.');
        setStatus('error');
        return;
      }
      setStatus('sent');
    } catch {
      setError('We could not reach the server. Check your connection and try again.');
      setStatus('error');
    }
  }

  if (status === 'sent') {
    return (
      <div role="status" className="motion-safe:animate-fade-up">
        <h2 ref={confirmation} tabIndex={-1} className="display text-[1.5rem]">
          Check your email
        </h2>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
          We sent a link to <span className="break-all text-foreground">{email.trim()}</span>. It
          works once and expires in an hour.
        </p>
        <p className="mt-4 text-[0.875rem] leading-relaxed text-muted-foreground">
          {intent === 'returning'
            ? 'Open the link to continue.'
            : intent === 'sprint'
              ? 'Open the link to review your sprint settings.'
              : 'Open the link to continue to your product questions.'}
        </p>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          className="mt-6 text-[0.875rem] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          Use a different address
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <Label htmlFor="email" className="mb-2 block">
          Email address
        </Label>
        <Input
          ref={emailField}
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          disabled={status === 'sending'}
        />
      </div>

      <div className="flex items-start gap-3">
        <Checkbox
          id="consent"
          required
          checked={consent}
          onCheckedChange={(value) => setConsent(value === true)}
          className="mt-0.5"
        />
        <Label
          htmlFor="consent"
          className="text-[0.875rem] font-normal leading-relaxed text-muted-foreground"
        >
          {intent === 'returning'
            ? 'Email me a one-time sign-in link.'
            : intent === 'sprint'
              ? 'I agree to receive daily task and recovery emails. I can unsubscribe at any time.'
              : 'I agree to receive emails about my plan for finding users. I can unsubscribe at any time.'}
        </Label>
      </div>

      <Button
        type="submit"
        className="w-full"
        size="lg"
        disabled={!email.trim() || !consent || status === 'sending'}
      >
        {status === 'sending' ? 'Sending…' : 'Send my link'}
      </Button>

      {error && (
        <p className="text-[0.8125rem] text-destructive" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
