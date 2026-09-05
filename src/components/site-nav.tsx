'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';

/**
 * The header's destinations, inline on a tablet and behind a button on a phone.
 *
 * Five links did not fit at 375px. They wrapped onto a second row and collided
 * with the wordmark, so the first thing anybody saw on a phone was a broken
 * header - on every page. The previous fix for a related problem had been to
 * force all five to stay visible at every width, on the reasoning that hiding
 * them left a phone with no route to the pages the site is about. That reason
 * still holds, which is why this is a menu rather than a shorter list: every
 * destination is still reachable, it just is not all painted at once.
 *
 * Deliberately not a full-screen overlay. It is five links; a sheet that
 * animates in over the whole page would be more machinery than the problem.
 */

const LINKS = [
  { href: '/begin', label: 'Start' },
  { href: '/ideas', label: 'Ideas' },
  { href: '/get-users', label: 'Get users' },
  { href: '/wall', label: 'The wall' },
  { href: '/dashboard', label: 'My sprint' },
] as const;

export function SiteNav() {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();

  // Any navigation closes it. Without this the panel stays open over the page
  // you just asked for, which reads as the tap not having worked.
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {/* ---- Tablet and up: the links themselves -------------------------- */}
      <nav className="hidden items-center gap-6 text-[0.8125rem] text-muted-foreground sm:flex">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="link-reveal">
            {link.label}
          </Link>
        ))}
        <ThemeToggle />
      </nav>

      {/* ---- Phone: a button ---------------------------------------------- */}
      <div className="flex items-center gap-1 sm:hidden">
        <ThemeToggle />
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="site-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="-mr-2 inline-flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/*
        The panel, positioned against the header rather than the button, so it
        spans the full width and its rows are the whole width to tap.
      */}
      <div
        id="site-menu"
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-border/60 bg-background/95 backdrop-blur-xl sm:hidden"
      >
        <nav className="mx-auto flex w-full max-w-measure flex-col px-6 py-2">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'flex min-h-12 items-center border-b border-border/40 text-[0.9375rem] last:border-b-0',
                pathname === link.href ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
