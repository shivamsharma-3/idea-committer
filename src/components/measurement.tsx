'use client';

import * as React from 'react';
import Script from 'next/script';
import { usePathname } from 'next/navigation';

/**
 * Google Analytics 4, off until the visitor says otherwise.
 *
 * PART 2 makes privacy the default, not an opt-in, and the same rule has to
 * apply to us watching them. So: nothing loads on first paint, Consent Mode v2
 * starts fully denied, and declining is one click that is never asked again.
 * No cookie wall, no "we value your privacy" essay, no second prompt.
 *
 * Renders nothing at all when NEXT_PUBLIC_GA_MEASUREMENT_ID is unset.
 */

const STORAGE_KEY = 'ic-measurement-consent';
type Consent = 'granted' | 'denied' | null;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

function readConsent(): Consent {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

export function Measurement({ measurementId }: { measurementId: string }) {
  const [consent, setConsent] = React.useState<Consent>(null);
  const [hydrated, setHydrated] = React.useState(false);
  const pathname = usePathname();

  React.useEffect(() => {
    setConsent(readConsent());
    setHydrated(true);
  }, []);

  // Page views on client navigation. Only ever fires once consent is granted.
  React.useEffect(() => {
    if (consent !== 'granted' || !window.gtag) return;
    window.gtag('event', 'page_view', { page_path: pathname });
  }, [consent, pathname]);

  const decide = React.useCallback((value: Exclude<Consent, null>) => {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Private browsing. The choice holds for this page view either way.
    }
    setConsent(value);
    window.gtag?.('consent', 'update', {
      analytics_storage: value,
    });
  }, []);

  if (!measurementId) return null;

  return (
    <>
      {consent === 'granted' && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
            strategy="afterInteractive"
          />
          <Script id="ga-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              window.gtag = gtag;
              gtag('js', new Date());
              gtag('consent', 'default', {
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied',
                analytics_storage: 'granted',
                wait_for_update: 500
              });
              gtag('config', '${measurementId}', {
                anonymize_ip: true,
                allow_google_signals: false,
                allow_ad_personalization_signals: false
              });
            `}
          </Script>
        </>
      )}

      {hydrated && consent === null && (
        <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-4 sm:justify-start sm:px-6 sm:pb-6">
          <div
            role="region"
            aria-label="Measurement preferences"
            className="pointer-events-auto w-full max-w-sm rounded-xl border border-border bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,0,0,0.18)] animate-fade-up"
          >
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
              May we count anonymous page visits to see which parts of this work? Nothing you write
              is ever included, and declining changes nothing about the product.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => decide('granted')}
                className="h-8 flex-1 rounded-md bg-primary px-3 text-[0.8125rem] font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                Allow
              </button>
              <button
                type="button"
                onClick={() => decide('denied')}
                className="h-8 flex-1 rounded-md border border-border bg-transparent px-3 text-[0.8125rem] font-medium text-foreground transition-colors hover:bg-muted"
              >
                No thanks
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Funnel events, mirrored to GA4 only when consent is live. First-party
 * analytics in lib/analytics.ts records these server-side regardless, so the
 * PART 10 metrics never depend on anyone accepting this.
 */
export function trackClient(name: string, params: Record<string, unknown> = {}): void {
  if (typeof window === 'undefined') return;
  window.gtag?.('event', name, params);
}
