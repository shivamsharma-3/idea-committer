'use client';

import * as React from 'react';
import { Copy, Check } from 'lucide-react';

/**
 * A small copy-to-clipboard button.
 *
 * Kept as a dedicated client component rather than inlined in the server
 * page so the rest of /get-users/messaging stays server-rendered.
 */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 font-mono text-[0.6875rem] text-muted-foreground hover:text-foreground bg-muted/40 hover:bg-muted border border-border/60 px-2 py-0.5 rounded transition-colors shrink-0"
    >
      {copied ? (
        <Check className="h-3 w-3 text-emerald-500" />
      ) : (
        <Copy className="h-3 w-3" />
      )}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}
