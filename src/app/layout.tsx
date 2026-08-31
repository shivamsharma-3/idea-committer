import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Inter, Newsreader } from 'next/font/google';
import { Measurement } from '@/components/measurement';
import { ThemeToggle } from '@/components/theme-toggle';
import { env } from '@/lib/env';
import './globals.css';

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

export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  title: {
    default: 'Idea Committer',
    template: '%s · Idea Committer',
  },
  description: 'The free tool that helps you finish what you start.',
  applicationName: 'Idea Committer',
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    siteName: 'Idea Committer',
    title: 'Idea Committer',
    description: 'The free tool that helps you finish what you start.',
    url: env.appUrl,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Idea Committer',
    description: 'The free tool that helps you finish what you start.',
  },
  // Google Search Console domain verification, when a token is configured.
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
    <html lang="en" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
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
      <body className="grain min-h-dvh font-sans">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-md"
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
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/65">
      <div className="mx-auto flex h-14 w-full max-w-[68rem] items-center justify-between px-6">
        <Link
          href="/"
          className="display text-[0.975rem] font-medium tracking-tight text-foreground transition-opacity duration-300 hover:opacity-70"
        >
          Idea Committer
        </Link>
        <nav className="flex items-center gap-4 text-[0.8125rem] text-muted-foreground">
          <Link href="/dashboard" className="link-underline transition-colors hover:text-foreground">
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
    <footer className="mt-20 border-t border-border/60">
      <div className="mx-auto flex w-full max-w-[68rem] flex-wrap items-center justify-between gap-4 px-6 py-8 text-[0.8125rem] text-muted-foreground">
        <p>The free tool that helps you finish what you start.</p>
        <nav className="flex items-center gap-5">
          <Link href="/privacy" className="transition-colors hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="transition-colors hover:text-foreground">
            Terms
          </Link>
          <a
            href="mailto:hello@ideacommitter.com"
            className="transition-colors hover:text-foreground"
          >
            Contact
          </a>
        </nav>
      </div>
    </footer>
  );
}
