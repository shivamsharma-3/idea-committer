import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Inter, JetBrains_Mono, Newsreader } from 'next/font/google';
import { Measurement } from '@/components/measurement';
import { PageBeacon } from '@/components/page-beacon';
import { ThemeToggle } from '@/components/theme-toggle';
import { Seal } from '@/components/brand/seal';
import { ScrollProgress } from '@/components/scroll-progress';
import { env } from '@/lib/env';
import './globals.css';

/*
 * Three faces:
 *   Newsreader  the serif display. Warm, editorial, the voice of the product.
 *   Inter       running text.
 *   JetBrains   every figure, label and deadline.
 *
 * The mono is the one addition to the original editorial pairing. Quit rates,
 * day counts and scores are the substance here, and setting them in tabular
 * monospace is what stops them reading as marketing copy.
 */
const sans = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const serif = Newsreader({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
  style: ['normal', 'italic'],
});

const mono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  title: {
    default: 'Idea Committer — finish what you start',
    template: '%s · Idea Committer',
  },
  description:
    'Pick something real to build. Get a day-by-day plan with a deliverable on every day. Prove each one before the next unlocks.',
  applicationName: 'Idea Committer',
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    siteName: 'Idea Committer',
    title: 'Idea Committer — finish what you start',
    description:
      'A day-by-day plan with a deliverable on every day. Proof required. The plan does not move until you do.',
    url: env.appUrl,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Idea Committer — finish what you start',
    description: 'Proof-required sprints for people who keep abandoning things.',
  },
  ...(env.googleSiteVerification
    ? { verification: { google: env.googleSiteVerification } }
    : {}),
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf8f5' },
    { media: '(prefers-color-scheme: dark)', color: '#16150f' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${serif.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/*
          Theme resolved before paint so a dark-mode visitor never sees a white
          flash. Inline because it must run before React hydrates.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('ic-theme');var d=window.matchMedia('(prefers-color-scheme: dark)').matches;if(t==='dark'||(!t&&d))document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh bg-background font-sans">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:border focus:bg-card focus:px-4 focus:py-2.5 focus:text-sm focus:shadow-float"
        >
          Skip to content
        </a>
        <div className="flex min-h-dvh flex-col">
          <SiteHeader />
          <main id="content" className="flex-1">
            {children}
          </main>
          <SiteFooter />
        </div>
        <Measurement measurementId={env.gaMeasurementId} />
        <PageBeacon />
      </body>
    </html>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
      <ScrollProgress />
      <div className="mx-auto flex h-14 w-full max-w-measure items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          {/* A small seal. Gives the wordmark something to sit against, and
              stands in for it on phones where the two together do not leave
              room for the navigation. */}
          <Seal
            size={26}
            className="shrink-0 text-primary transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:rotate-[18deg]"
          />
          <span className="display hidden text-[1.0625rem] leading-none sm:inline">
            Idea Committer
          </span>
        </Link>

        {/*
          Every destination is reachable at every width. Ideas and The wall
          used to be `hidden sm:inline`, which left a phone with one link in
          the header and no route to the two pages the site is actually about.
        */}
        <nav className="flex items-center gap-4 text-[0.75rem] text-muted-foreground sm:gap-6 sm:text-[0.8125rem]">
          <Link href="/begin" className="link-reveal">
            Start
          </Link>
          <Link href="/ideas" className="link-reveal">
            Ideas
          </Link>
          <Link href="/get-users" className="link-reveal">
            Get users
          </Link>
          <Link href="/wall" className="link-reveal">
            The wall
          </Link>
          <Link href="/dashboard" className="link-reveal">
            My sprint
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

/*
 * Flat and recessed, not another mesh panel. The closing CTA above it is a
 * full-bleed mesh section, and two lit panels in a row read as one continuous
 * band - the page appeared to end twice.
 *
 * It settles on the same muted ground the stats strip uses near the top, so
 * the page has one consistent treatment for its utility bands. The hairline
 * this comment used to describe is gone; see the note on the element itself.
 */
function SiteFooter() {
  return (
    /*
      No seam and no flat tint.

      The footer used to carry a hairline plus a solid `bg-muted/25`, and the
      hairline was never the problem - a flat tint meeting the section above it
      makes a hard horizontal step whatever you draw on top of it. The tone
      fades in from nothing instead, so the boundary has no edge to see.

      The fade is short on purpose. At 38% of a 550px footer it was two hundred
      pixels of empty transition sitting on top of the content, which read as a
      hole in the page rather than a soft edge - the page appeared to end, then
      end again. Ten percent is enough to lose the line and no more.
    */
    <footer className="relative overflow-hidden bg-[linear-gradient(to_bottom,transparent,hsl(var(--muted)/0.25)_10%)]">
      <div className="relative mx-auto w-full max-w-measure px-6">
        <div className="grid gap-10 pb-10 pt-12 sm:grid-cols-[1fr_auto]">
          <div>
            <div className="flex items-center gap-2.5">
              <Seal size={26} className="text-primary" />
              <p className="display text-[1.25rem] leading-none">Idea Committer</p>
            </div>
            <p className="mt-4 max-w-[34ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              A structure that makes quitting harder than continuing.
            </p>
          </div>

          {/*
            items-start, because these are flex items and would otherwise
            stretch to the height of the column beside them - 91px for 20px of
            text. Two things went wrong with that. The hover underline is
            painted at the bottom of the box, so it appeared seventy pixels
            below the word it belonged to; and the link stayed clickable that
            whole way down, so a click in the empty space under "Privacy"
            navigated to Privacy.
          */}
          <nav className="flex flex-wrap items-start gap-x-8 gap-y-2 text-[0.8125rem] text-muted-foreground sm:justify-end">
            <Link href="/ideas" className="link-reveal">
              Ideas
            </Link>
            <Link href="/get-users" className="link-reveal">
              Get users
            </Link>
            <Link href="/wall" className="link-reveal">
              The wall
            </Link>
            <Link href="/privacy" className="link-reveal">
              Privacy
            </Link>
            <Link href="/terms" className="link-reveal">
              Terms
            </Link>
            <a href="mailto:ideacommitter@gmail.com" className="link-reveal">
              Contact
            </a>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-border/60 py-5">
          {['No ads', 'No data selling', 'Private by default'].map((claim) => (
            <span
              key={claim}
              className="inline-flex items-center gap-2 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground"
            >
              <span className="size-1.5 rounded-full bg-moss" />
              {claim}
            </span>
          ))}
        </div>
      </div>
    </footer>
  );
}
