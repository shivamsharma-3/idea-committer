'use client';
import { useEffect, useState } from 'react';
import { CONSENT_KEY, VISIT_KEY } from '@/lib/page-metrics';

export function Measurement() {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    function read() {
      try {
        setEnabled(localStorage.getItem(CONSENT_KEY) === 'yes');
      } catch {
        setStatus('Browser storage is unavailable. Detailed measurement is off.');
      }
    }
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);
  function update() {
    try {
      localStorage.setItem(CONSENT_KEY, enabled ? 'no' : 'yes');
      setEnabled(!enabled);
      setStatus(enabled ? 'Detailed measurement is off.' : 'Enabled for future page views.');
      if (enabled) sessionStorage.removeItem(VISIT_KEY);
    } catch {
      setStatus('Could not save this preference. Check browser storage settings.');
    }
  }
  return (
    <div className="rounded-xl border bg-card p-4">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Detailed visitor measurement"
        onClick={update}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold text-foreground"
      >
        Detailed visitor measurement
        <span
          aria-hidden
          className="rounded-full bg-primary px-3 py-1 text-sm text-primary-foreground"
        >
          {enabled ? 'On' : 'Off'}
        </span>
      </button>
      <p className="text-sm text-muted-foreground">
        This choice applies to everyone using this browser profile.
      </p>
      <p role="status" className="text-sm text-primary">
        {status}
      </p>
    </div>
  );
}
