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
  { href: '/ideas', label: 'Idea library' },
  { href: '/get-users', label: 'Get users' },
  { href: '/wall', label: 'The Wall' },
  { href: '/dashboard', label: 'My sprint' },
  { href: '/begin', label: 'Start a sprint' },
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
      pathname === '/notifications' ||
      pathname === '/accountability' ||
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
  const trigger = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);

  // Any navigation closes it. Without this the panel stays open over the page
  // you just asked for, which reads as the tap not having worked.
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    function dismiss(event: Event) {
      const target = event.target;
      if (
        target instanceof Node &&
        !trigger.current?.contains(target) &&
        !panel.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    const desktop = window.matchMedia('(min-width: 48rem)');
    const close = () => setOpen(false);
    desktop.addEventListener('change', close);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('keydown', onKey);
    return () => {
      desktop.removeEventListener('change', close);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="flex items-center gap-1 md:gap-5">
      {/* ---- Tablet and up: the links themselves -------------------------- */}
      <nav
        aria-label="Primary"
        className="hidden items-center gap-4 text-[.8125rem] md:flex lg:gap-7 lg:text-sm"
      >
        {LINKS.map((link) => {
          const active = isNavLinkActive(link.href, pathname);
          return (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              aria-current={active ? 'page' : undefined}
              data-active={active ? 'true' : undefined}
              className={cn(
                'group relative inline-flex min-h-11 items-center py-1 font-medium select-none transition-colors duration-250 ease-expo',
                link.href === '/begin'
                  ? 'rounded-full border border-primary/45 bg-primary/[.04] px-4 text-primary hover:bg-primary hover:text-primary-foreground'
                  : active
                    ? 'text-[hsl(var(--nav-accent))]'
                    : 'text-muted-foreground hover:text-[hsl(var(--nav-accent))]',
              )}
            >
              {link.label}
              {/* Gradient underline: blooms from center on hover, collapses on out */}
              <span
                aria-hidden
                className={cn(
                  'absolute inset-x-0 bottom-1 h-px origin-center transition-transform duration-250 ease-expo pointer-events-none',
                  link.href === '/begin'
                    ? 'hidden'
                    : active
                      ? 'scale-x-100'
                      : 'scale-x-0 group-hover:scale-x-100',
                )}
                style={{
                  background:
                    'linear-gradient(to right, transparent, hsl(var(--nav-accent)), transparent)',
                }}
              />
            </Link>
          );
        })}
      </nav>

      {/* ---- Phone: a button ---------------------------------------------- */}
      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle />
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          ref={trigger}
          aria-expanded={open}
          aria-controls="site-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="-mr-2 inline-flex size-11 md:hidden items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/*
        The panel, positioned against the header rather than the button, so it
        spans the full width and its rows are the whole width to tap.
      */}
      <div
        ref={panel}
        id="site-menu"
        hidden={!open}
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto scroll-py-2 overscroll-contain border-b bg-card shadow-md md:hidden"
      >
        <nav aria-label="Primary" className="mx-auto flex w-full max-w-measure flex-col px-4 py-2">
          {LINKS.map((link) => {
            const active = isNavLinkActive(link.href, pathname);
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                onFocus={(event) =>
                  event.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' })
                }
                onClick={() => setOpen(false)}
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : undefined}
                className={cn(
                  'flex min-h-12 items-center justify-between border-b border-border/40 text-[0.9375rem] last:border-b-0 transition-colors duration-200 ease-expo',
                  active
                    ? 'text-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span>{link.label}</span>
                {active && <span className="size-1.5 rounded-full bg-primary" aria-hidden />}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
