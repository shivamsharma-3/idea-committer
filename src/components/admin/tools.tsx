'use client';
import { LogOut, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

export function AdminTools() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    function verify(e: PageTransitionEvent) {
      if (e.persisted) window.location.reload();
    }
    function signedOut(e: StorageEvent) {
      if (e.key === 'admin-signout') window.location.replace('/admin');
    }
    window.addEventListener('pageshow', verify);
    window.addEventListener('storage', signedOut);
    return () => {
      window.removeEventListener('pageshow', verify);
      window.removeEventListener('storage', signedOut);
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function signOut() {
    setBusy(true);
    try {
      const result = await fetch('/api/admin/session', { method: 'DELETE' });
      if (!result.ok) throw Error();
      try {
        localStorage.setItem('admin-signout', String(Date.now()));
      } catch {
        /* browser storage disabled */
      }
      window.location.replace('/admin');
    } catch {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <button
        type="button"
        className="flex min-h-10 items-center gap-2 text-primary hover:underline"
        onClick={() => window.location.reload()}
      >
        <RefreshCw size={15} />
        Refresh
      </button>
      <button
        type="button"
        className="flex min-h-10 items-center gap-2 hover:underline"
        disabled={busy || !ready}
        onClick={signOut}
      >
        <LogOut size={15} />
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
      {error && (
        <p className="text-destructive" role="alert">
          Sign-out failed. Try again.
        </p>
      )}
    </div>
  );
}
