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

function isNavLinkActive(href: string, pathname: string): boolean {
  if (href === '/get-users') {
    return pathname === '/get-users' || pathname.startsWith('/get-users/');
  }
  if (href === '/ideas') {
    return pathname === '/ideas' || pathname.startsWith('/ideas/');
  }
  if (href === '/wall') {
    return pathname === '/wall' || pathname.startsWith('/wall/');
  }
  if (href === '/dashboard') {
    return (
      pathname === '/dashboard' ||
      pathname.startsWith('/dashboard/') ||
      pathname.startsWith('/sprint')
    );
  }
  if (href === '/begin') {
    return (
      pathname === '/begin' ||
      pathname.startsWith('/begin/') ||
      pathname.startsWith('/setup') ||
      pathname.startsWith('/score')
    );
  }
  return pathname === href;
}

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
      <nav className="hidden items-center gap-1 text-[0.8125rem] sm:flex">
        {LINKS.map((link) => {
          const active = isNavLinkActive(link.href, pathname);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? 'page' : undefined}
              data-active={active ? 'true' : undefined}
              className={cn(
                'group relative inline-flex items-center px-3 py-1.5 rounded-full text-[0.8125rem] font-medium select-none transition-colors duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
                active
                  ? 'text-foreground bg-muted/80 border border-border/70 shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {/* Floating pill capsule background with smooth in & out scale/opacity transition */}
              {!active && (
                <span
                  className="absolute inset-0 rounded-full bg-muted/70 dark:bg-muted/60 -z-10 opacity-0 scale-90 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:opacity-100 group-hover:scale-100 pointer-events-none"
                  aria-hidden
                />
              )}
              <span>{link.label}</span>
            </Link>
          );
        })}
        <div className="ml-1.5 pl-1.5 border-l border-border/40">
          <ThemeToggle />
        </div>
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
          {LINKS.map((link) => {
            const active = isNavLinkActive(link.href, pathname);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : undefined}
                className={cn(
                  'flex min-h-12 items-center justify-between px-3 rounded-lg border-b border-border/40 text-[0.9375rem] last:border-b-0 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
                  active ? 'text-foreground font-medium bg-muted/60' : 'text-muted-foreground hover:text-foreground hover:bg-muted/30',
                )}
              >
                <span>{link.label}</span>
                {active && (
                  <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
