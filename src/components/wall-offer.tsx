'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

/**
 * "I have been past this point."
 *
 * A relay with one direction and no return path. The sender never learns who
 * the entry belongs to; the owner never learns the sender's address; nothing
 * is published back onto the wall. If an offer is worth taking up, the message
 * itself has to carry enough for the reader to find them — which filters
 * offers far better than any form here could.
 *
 * The obvious version of this feature is a message thread, and it is the wrong
 * one. The people most motivated to contact a public failure are not, on
 * average, the people that failure needs to hear from.
 */
export function WallOffer({ entryId, idea }: { entryId: string; idea: string }) {
  const [open, setOpen] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  if (sent) {
    return (
      <p className="mt-3 border-l-2 border-primary bg-primary/[0.05] px-3.5 py-2.5 text-[0.875rem] leading-relaxed">
        {sent}
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-[0.8125rem] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        I have been past this point — offer to help
      </button>
    );
  }

  return (
    <div className="mt-3.5 border-t pt-3.5">
      <p className="text-[0.875rem] leading-relaxed">
        What can you actually help with?
      </p>
      <p className="mt-1 max-w-[52ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
        This is passed on as one email and nothing else. You will not learn who they are, they
        will not get your address, and there is no reply route back through us — so if you want
        them to be able to reach you, put that in the message.
      </p>

      <Textarea
        rows={3}
        className="mt-3"
        value={message}
        maxLength={700}
        onChange={(event) => setMessage(event.target.value)}
        placeholder={`I got stuck on the same part of ${idea}. What worked was…`}
      />

      {error && <p className="mt-2 text-[0.8125rem] text-clay">{error}</p>}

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
              setSent(body.data.message);
            } catch {
              setError('The network dropped. Nothing was sent.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Passing it on…' : 'Send it'}
        </Button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-[0.8125rem] text-muted-foreground hover:text-foreground"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
