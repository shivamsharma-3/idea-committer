'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { getSessionId } from '@/lib/session-id';
import { AUTH_INTENT, type AuthIntent } from '@/lib/auth-intent';

export function RegisterForm({ scoreId, intent = 'sprint' }: { scoreId?: string; intent?: AuthIntent }) {
  const [email, setEmail] = React.useState('');
  const [consent, setConsent] = React.useState(false);
  const [status, setStatus] = React.useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = React.useState<string | null>(null);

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
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <h2 className="display text-[1.5rem]">Check your email</h2>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
          We sent a link to <span className="text-foreground">{email.trim()}</span>. It works once
          and expires in an hour.
        </p>
        <p className="mt-4 text-[0.875rem] leading-relaxed text-muted-foreground">
          Nothing has been created yet. Opening the link is what starts your account, and there is
          no password to set.
        </p>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          className="mt-6 text-[0.875rem] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          Use a different address
        </button>
      </motion.div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <Label htmlFor="email" className="mb-2 block">
          {AUTH_INTENT[intent].fieldLabel}
        </Label>
        <Input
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
          checked={consent}
          onCheckedChange={(value) => setConsent(value === true)}
          className="mt-0.5"
        />
        <Label
          htmlFor="consent"
          className="text-[0.875rem] font-normal leading-relaxed text-muted-foreground"
        >
          {intent === 'sprint'
            ? 'I agree to receive daily check-in reminders. One email a day at a time I choose, and I can stop them from any of them.'
            : 'I agree to receive emails about this. You can stop them from any of them.'}
        </Label>
      </div>

      <Button type="submit" size="lg" disabled={!email.trim() || !consent || status === 'sending'}>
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
