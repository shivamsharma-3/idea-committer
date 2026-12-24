'use client';

/**
 * Anonymous L1 session id (TICKET-017).
 *
 * sessionStorage only, no cookie, no fingerprint, no PII. It exists so that a
 * visitor who scores three ideas and leaves is one row in the funnel rather
 * than three, and so their score survives a refresh.
 */

const KEY = 'ic_session_id';
let inMemory: string | undefined;

export function getSessionId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.sessionStorage.getItem(KEY);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    window.sessionStorage.setItem(KEY, created);
    return created;
  } catch {
    // Keep scoring and registration on the same session during client navigation.
    return (inMemory ??= Math.random().toString(36).slice(2) + Date.now().toString(36));
  }
}
