'use client';
import { clearWeekDraft } from '@/lib/week-draft';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VISIT_KEY } from '@/lib/page-metrics';

export function AccountActions({ userId }: { userId: string }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(remove: boolean) {
    if (busy || (remove && typed !== 'DELETE')) return;
    setBusy(true);
    setError('');
    try {
      const result = await fetch(remove ? '/api/account/delete' : '/api/account/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(remove ? { userId, confirm: typed } : {}),
      });
      if (!result.ok) throw new Error();
      clearWeekDraft();
      try {
        localStorage.removeItem('ic_session_id');
        sessionStorage.removeItem('ic_session_id');
        sessionStorage.removeItem(VISIT_KEY);
        localStorage.setItem('ic-signout', String(Date.now()));
      } catch {
        /* An unavailable storage area does not affect server revocation. */
      }
      location.replace('/');
    } catch {
      setError(
        'Could not confirm the change. Refresh the page and check your account before retrying.',
      );
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-card p-5">
        <h2 className="display text-2xl">Signed-in devices</h2>
        <p className="my-3 text-sm text-muted-foreground">
          Sign out of this account on every device and cancel unused sign-in links. Use a fresh
          email link to come back.
        </p>
        <Button disabled={busy} onClick={() => submit(false)}>
          Sign out everywhere
        </Button>
      </section>
      <details className="rounded-xl border bg-card p-5">
        <summary className="cursor-pointer font-medium text-destructive">Delete account</summary>
        <p className="my-4 text-sm leading-6">
          This permanently removes access, your profile, saved scores, sprint writing, proof and Get
          Users campaigns. Public entries are hidden. De-identified records of sprint outcomes
          remain. Download your data first if you want a copy.
        </p>
        <label htmlFor="confirm-delete" className="text-sm font-medium">
          Type DELETE to confirm
        </label>
        <Input
          id="confirm-delete"
          className="my-3"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <Button
          variant="outline"
          className="text-destructive"
          disabled={busy || typed !== 'DELETE'}
          onClick={() => submit(true)}
        >
          Permanently delete account
        </Button>
      </details>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
