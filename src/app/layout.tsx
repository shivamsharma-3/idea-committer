import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Inter, JetBrains_Mono, Newsreader } from 'next/font/google';
import { Measurement } from '@/components/measurement';
import { ThemeToggle } from '@/components/theme-toggle';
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
      </body>
    </html>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-measure items-center justify-between px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          {/* A small seal. Gives the wordmark something to sit against. */}
          <span className="grid size-7 place-items-center rounded-full border border-primary/30 bg-primary/10">
            <span className="size-2 rounded-full bg-primary transition-transform duration-300 group-hover:scale-125" />
          </span>
          <span className="display text-[1.0625rem] leading-none">Idea Committer</span>
        </Link>

        <nav className="flex items-center gap-6 text-[0.8125rem] text-muted-foreground">
          <Link href="/ideas" className="link-reveal hidden sm:inline">
            Ideas
          </Link>
          <Link href="/wall" className="link-reveal hidden sm:inline">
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

function SiteFooter() {
  return (
    <footer className="relative mt-24 overflow-hidden border-t border-border/60">
      <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative mx-auto w-full max-w-measure px-6">
        <div className="grid gap-10 py-14 sm:grid-cols-[1fr_auto]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-full border border-primary/30 bg-primary/10">
                <span className="size-2 rounded-full bg-primary" />
              </span>
              <p className="display text-[1.25rem] leading-none">Idea Committer</p>
            </div>
            <p className="mt-4 max-w-[34ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              A structure that makes quitting harder than continuing.
            </p>
          </div>

          <nav className="flex flex-wrap gap-x-8 gap-y-2 text-[0.8125rem] text-muted-foreground sm:justify-end">
            <Link href="/ideas" className="link-reveal">
              Ideas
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
            <a href="mailto:hello@ideacommitter.com" className="link-reveal">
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
