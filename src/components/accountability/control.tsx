'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

const labels = {
  accept: 'Accept invitation',
  decline: 'Decline access',
  restore: 'Restore sprint',
  hide: 'Remove from Wall',
  open: 'Allow offers',
  close: 'Stop offers',
  revoke: 'Revoke link',
};
const prompts = {
  hide: 'Remove this public entry and close offers? This cannot be reversed. Your sprint history and cooldown stay the same.',
  revoke: 'Revoke this invitation? The current link will stop working immediately.',
  restore:
    'Resume this sprint on its existing schedule? This removes its Wall entry and clears the cooldown for this quit.',
  decline: 'Close this invitation permanently? The link will stop working.',
  open: 'Allow visitors to send you moderated suggestions by email?',
};

type Props =
  | { action: 'accept' | 'decline'; token: string }
  | { action: 'restore' | 'hide' | 'revoke' | 'open' | 'close'; id: string; sprintId: string };
export function Control(props: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [declined, setDeclined] = useState(false);
  const [offerAction, setOfferAction] = useState<'open' | 'close' | null>(null);
  const action = offerAction ?? props.action;
  async function submit() {
    if (busy) return;
    if (action in prompts && !window.confirm(prompts[action as keyof typeof prompts])) return;
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/accountability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...props, action }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.message);
        return;
      }
      if (action === 'restore') {
        window.location.assign('/dashboard?restored=1');
        return;
      }
      if (action === 'decline') {
        setDeclined(true);
        window.location.replace('/watch/closed');
        return;
      }
      if (action === 'open' || action === 'close') {
        // Keep the status and button in sync as soon as the server confirms the change.
        setOfferAction(action === 'open' ? 'close' : 'open');
      }
      router.refresh();
    } catch {
      setError('Could not confirm the change. Refresh and try again.');
    } finally {
      setBusy(false);
    }
  }
  if (declined) return <p role="status">Access closed.</p>;
  return (
    <div className="max-w-full">
      {(action === 'open' || action === 'close') && (
        <p role="status" className="mb-2 text-sm text-muted-foreground">
          {action === 'close' ? 'Open to offers' : 'Offers closed'}
        </p>
      )}
      <Button
        onClick={submit}
        disabled={busy}
        variant={action === 'restore' || action === 'accept' ? 'default' : 'outline'}
      >
        {busy ? 'Updating…' : labels[action]}
      </Button>
      {error && (
        <p role="alert" className="mt-2 max-w-sm text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
