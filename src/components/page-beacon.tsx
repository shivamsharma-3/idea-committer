'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

/**
 * Tells the server a page was viewed, and nothing else about who viewed it.
 *
 * Client-side on purpose, for two reasons. Most crawlers never run it, which
 * keeps bot traffic out of the count without maintaining a user-agent
 * blocklist. And doing it here rather than in middleware means the request
 * carries no server context to accidentally record - there is no IP in scope
 * to be tempted by.
 *
 * It sends the pathname and the referrer. Not the anonymous scoring session
 * id, which the privacy policy promises never leaves the device except with a
 * score, and not anything derived from it.
 */
export function PageBeacon() {
  const pathname = usePathname();

  // The referrer only means anything on the first page of a visit. After an
  // internal navigation it is this site, which the server reads as "direct"
  // anyway - sending it would just be noise.
  const first = React.useRef(true);

  React.useEffect(() => {
    if (!pathname) return;

    const body = JSON.stringify({
      path: pathname,
      ref: first.current ? document.referrer || undefined : undefined,
    });
    first.current = false;

    try {
      /*
       * sendBeacon survives the page being closed mid-request, which a normal
       * fetch does not - somebody who bounces immediately is exactly the view
       * worth counting. It is also fire-and-forget by design, so there is no
       * response to handle and nothing to block paint.
       */
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        navigator.sendBeacon('/api/track/view', new Blob([body], { type: 'application/json' }));
        return;
      }
      void fetch('/api/track/view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => null);
    } catch {
      // A counter is never worth an error in front of anybody.
    }
  }, [pathname]);

  return null;
}
