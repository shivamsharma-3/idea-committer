import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Archivo, Inter, JetBrains_Mono } from 'next/font/google';
import { Measurement } from '@/components/measurement';
import { ThemeToggle } from '@/components/theme-toggle';
import { env } from '@/lib/env';
import './globals.css';

/*
 * Three faces, each with one job:
 *   Archivo   display and headings, heavy and tight
 *   Inter     running text
 *   JetBrains every figure, label and piece of data
 *
 * The mono is not decorative. Quit rates, day counts, scores and deadlines
 * are the substance of this product, and setting them in tabular monospace is
 * what stops them reading as marketing copy.
 */
const sans = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const display = Archivo({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  weight: ['600', '700', '800'],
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
    { media: '(prefers-color-scheme: dark)', color: '#131211' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${display.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('ic-theme');var d=window.matchMedia('(prefers-color-scheme: dark)').matches;if(t==='dark'||(!t&&d))document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh font-sans">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:border focus:bg-card focus:px-3 focus:py-2 focus:text-sm"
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
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-12 w-full max-w-measure items-center justify-between border-x px-4 sm:px-6">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="display text-[0.9375rem] leading-none">Idea Committer</span>
        </Link>

        <nav className="flex items-center gap-5 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground">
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
    <footer className="border-t">
      <div className="mx-auto w-full max-w-measure border-x px-4 sm:px-6">
        <div className="grid gap-8 py-10 sm:grid-cols-[1fr_auto]">
          <div>
            <p className="display text-[1.25rem] leading-none">Idea Committer</p>
            <p className="mt-3 max-w-[32ch] text-[0.875rem] leading-relaxed text-muted-foreground">
              A structure that makes quitting harder than continuing.
            </p>
          </div>

          <nav className="flex flex-wrap gap-x-8 gap-y-2 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground sm:justify-end">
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

        <div className="border-t py-4">
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground">
            No ads. No data selling. Private by default.
          </p>
        </div>
      </div>
    </footer>
  );
}
