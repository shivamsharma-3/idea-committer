'use client';

import * as React from 'react';
import { Moon, Sun } from 'lucide-react';

/**
 * The inline script in the root layout resolves the theme before first paint;
 * this is the only thing that writes the preference it reads.
 *
 * Renders a fixed-size placeholder until mounted so the header does not shift
 * when hydration lands, and so the server and client agree on the first pass.
 */
export function ThemeToggle() {
  const [mounted, setMounted] = React.useState(false);
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
    setMounted(true);
  }, []);

  function toggle() {
    const next = !document.documentElement.classList.contains('dark');
    setDark(next);
    // Apply the entire palette together so foreground colors never lag the surface.
    const root = document.documentElement;
    root.dataset.switchingTheme = '';
    root.classList.toggle('dark', next);
    requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.switchingTheme));
    try {
      localStorage.setItem('ic-theme', next ? 'dark' : 'light');
    } catch {
      // Private browsing. The choice still holds for this tab.
    }
  }

  if (!mounted) return <div className="size-11" aria-hidden />;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="grid size-11 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
