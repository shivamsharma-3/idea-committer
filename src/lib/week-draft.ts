// One campaign note per tab. Never persist a self-confirmation.
const KEY = 'offpaper:week-draft';
let expiry: ReturnType<typeof setTimeout> | undefined;

export function expireWeekDraft() {
  try {
    clearTimeout(expiry);
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    const remaining = JSON.parse(raw)?.expires - Date.now();
    if (remaining > 0 && remaining <= 30 * 60_000) expiry = setTimeout(expireWeekDraft, remaining);
    else clearWeekDraft();
  } catch {
    clearWeekDraft();
  }
}

export function clearWeekDraft(id?: string) {
  try {
    if (!id || JSON.parse(sessionStorage.getItem(KEY) ?? 'null')?.id === id)
      sessionStorage.removeItem(KEY);
  } catch {
    /* Storage is optional. */
  }
}

export function readWeekDraft(id: string): string {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (saved?.id === id && saved.expires > Date.now() && typeof saved.text === 'string')
      return saved.text;
    clearWeekDraft();
  } catch {
    clearWeekDraft();
  }
  return '';
}

export function storeWeekDraft(id: string, text: string) {
  try {
    if (text)
      sessionStorage.setItem(KEY, JSON.stringify({ id, text, expires: Date.now() + 30 * 60_000 }));
    else clearWeekDraft(id);
    expireWeekDraft();
    return true;
  } catch {
    clearWeekDraft(id);
    return false;
  }
}
