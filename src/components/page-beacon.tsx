'use client';
import { clearWeekDraft, expireWeekDraft } from '@/lib/week-draft';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { CONSENT_KEY, VISIT_KEY, metricPath } from '@/lib/page-metrics';

export function PageBeacon() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    expireWeekDraft();
    const reset = (event: StorageEvent) => {
      if (event.key === 'ic-signout') {
        clearWeekDraft();
        try {
          sessionStorage.removeItem('ic_session_id');
          sessionStorage.removeItem(VISIT_KEY);
        } catch {}
        if (!location.pathname.startsWith('/admin')) location.replace('/');
      }
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && !location.pathname.startsWith('/admin')) location.reload();
    };
    window.addEventListener('storage', reset);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('storage', reset);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  useEffect(() => {
    if (process.env.IDEA_PRIVATE_BUILD === '1') return;
    const path = metricPath(pathname);
    if (!path) return;
    let visitorId: string | undefined;
    try {
      if (localStorage.getItem(CONSENT_KEY) === 'yes') {
        const id = sessionStorage.getItem(VISIT_KEY) || crypto.randomUUID();
        sessionStorage.setItem(VISIT_KEY, id);
        visitorId = id;
      } else sessionStorage.removeItem(VISIT_KEY);
    } catch {
      /* Aggregate counts work without storage. */
    }
    let ref: string | undefined;
    if (first.current && document.referrer) {
      try {
        ref = new URL(document.referrer).origin;
      } catch {
        /* No source. */
      }
    }
    first.current = false;
    void fetch('/api/track/view', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, ref, visitorId }),
    }).catch(() => {});
  }, [pathname]);
  return null;
}
