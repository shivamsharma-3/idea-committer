'use client';

import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function AdminLogin() {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => setReady(true), []);
  const [token, setToken] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim() }),
      });

      if (response.ok) {
        window.location.reload();
        return;
      }

      const body = await response.json().catch(() => ({ message: 'That did not work.' }));
      setError(body.message ?? 'That did not work.');
    } catch {
      setError('Unable to sign in. Check your connection.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 max-w-sm">
      <Label htmlFor="admin-token">Admin token</Label>
      <Input
        id="admin-token"
        type="password"
        disabled={!ready}
        autoComplete="off"
        value={token}
        onChange={(event) => setToken(event.target.value)}
        className="mt-2"
        placeholder="ADMIN_TOKEN"
      />
      {error && (
        <p role="alert" className="mt-2 text-[0.8125rem] text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending || !token.trim()} className="mt-4">
        {pending ? 'Checking' : 'Sign in'}
      </Button>
    </form>
  );
}
