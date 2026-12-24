'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

/** The offer is a one-way, opt-in email. */
export function WallOffer({ entryId, idea }: { entryId: string; idea: string }) {
  const [open, setOpen] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  if (sent) {
    return (
      <p
        role="status"
        className="mt-3 border-l-2 border-primary bg-primary/[0.05] px-3.5 py-2.5 text-[0.875rem] leading-relaxed"
      >
        {sent}
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 rounded-lg border border-primary/25 px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10"
      >
        Offer a suggestion
      </button>
    );
  }

  return (
    <div className="mt-3.5 border-t pt-3.5">
      <p className="text-[0.875rem] leading-relaxed">What worked for you?</p>
      <p className="mt-1 max-w-[52ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
        Share one practical step in 20–700 characters. This goes by email after review. Keep contact
        details private. There is no reply thread.
      </p>

      <Textarea
        aria-label="Your suggestion"
        rows={3}
        className="mt-3"
        value={message}
        maxLength={700}
        onChange={(event) => setMessage(event.target.value)}
        placeholder={`I got stuck on the same part of ${idea}. What worked was…`}
      />

      <p className="mt-1 text-right text-xs text-muted-foreground">{message.trim().length} / 700</p>
      {error && (
        <p role="alert" className="mt-2 text-[0.8125rem] text-clay">
          {error}
        </p>
      )}

      <div className="mt-3 flex items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || message.trim().length < 20}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const response = await fetch('/api/wall/offer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ entryId, message: message.trim() }),
              });
              const body = await response.json().catch(() => null);
              if (!response.ok) {
                setError(body?.message ?? 'That did not go through.');
                return;
              }
              setSent(body.message);
            } catch {
              setError('Could not confirm submission. Check your connection.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Passing it on…' : 'Submit suggestion'}
        </Button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="text-[0.8125rem] text-muted-foreground hover:text-foreground"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
