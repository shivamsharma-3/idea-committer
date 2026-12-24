import type { Metadata } from 'next';
import { Mail } from 'lucide-react';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/register-form';
import { getCurrentUser } from '@/lib/auth';
import { AUTH_INTENT, parseIntent, reminderDestination } from '@/lib/auth-intent';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ intent?: string }>;
}): Promise<Metadata> {
  // The tab title is the first thing that tells somebody they are in the right
  // place, and a static "Start your sprint" told half of them they were not.
  const { intent } = await searchParams;
  return {
    title: AUTH_INTENT[parseIntent(intent)].title,
    robots: { index: false, follow: false },
  };
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ score?: string; intent?: string; to?: string }>;
}) {
  const { score, intent: rawIntent, to } = await searchParams;
  const returnPath = reminderDestination(to);
  const intent = parseIntent(rawIntent);
  const config = AUTH_INTENT[intent];

  // Someone already signed in does not need to ask for another link - send
  // them to set up their sprint (carrying their score if they have one) or to their intent destination.
  const user = await getCurrentUser();
  if (user) {
    if (intent === 'sprint') {
      redirect(score ? `/setup?score=${encodeURIComponent(score)}` : '/setup');
    }
    redirect(intent === 'returning' ? returnPath : config.destination);
  }

  const sprint = intent === 'sprint';
  return (
    <div className="mx-auto w-full max-w-[36rem] px-5 py-10 sm:px-6 sm:py-16">
      <p className="eyebrow flex items-center gap-2">
        <Mail aria-hidden className="size-4" />
        Email sign-in
      </p>
      <h1 className="display mt-6 text-[clamp(2.25rem,7vw,3rem)] leading-tight">
        {sprint && score ? 'Continue with your idea' : config.title}
      </h1>
      <p className="mt-3 text-[.9375rem] leading-relaxed text-muted-foreground">
        {intent === 'returning'
          ? config.blurb
          : sprint
            ? 'We’ll email you a sign-in link. You’ll choose a check-in time, set your privacy and review everything before you start.'
            : 'Sign in to answer seven questions about your product and audience. You’ll get a plan for reaching potential users.'}
      </p>
      <div className="mt-7 rounded-2xl border bg-card p-5 shadow-md sm:p-7">
        <RegisterForm
          scoreId={score}
          intent={intent}
          returnPath={intent === 'returning' ? returnPath : undefined}
        />
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Free to use · No password or card required
      </p>
    </div>
  );
}
