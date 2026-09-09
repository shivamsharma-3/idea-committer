import type { Metadata } from 'next';
import { BAN_DAYS } from '@/lib/phases';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/register-form';
import { getCurrentUser } from '@/lib/auth';
import { AUTH_INTENT, parseIntent } from '@/lib/auth-intent';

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
  searchParams: Promise<{ score?: string; intent?: string }>;
}) {
  const { score, intent: rawIntent } = await searchParams;
  const intent = parseIntent(rawIntent);
  const config = AUTH_INTENT[intent];

  // Someone already signed in does not need to ask for another link - send
  // them to set up their sprint (carrying their score if they have one) or to their intent destination.
  const user = await getCurrentUser();
  if (user) {
    if (intent === 'sprint') {
      redirect(score ? `/setup?score=${encodeURIComponent(score)}` : '/setup');
    }
    redirect(config.destination);
  }

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6 sm:py-24">
      <p className="eyebrow">Registration</p>
      <h1 className="display mt-5 text-[clamp(2.25rem,7vw,3.5rem)]">{config.title}</h1>
      <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">{config.blurb}</p>

      <div className="mt-10">
        <RegisterForm scoreId={score} intent={intent} />
      </div>

      <div className="mt-12 border-t pt-8">
        <ul className="max-w-[52ch] space-y-3 text-[0.875rem] leading-relaxed text-muted-foreground">
          <li>No password. You sign in with a link each time.</li>
          <li>Private by default. You choose who can see your progress before you start.</li>
          <li>Three skips across the whole sprint. Emergencies are approved without questions.</li>
          <li>
            Quitting after you launch means you cannot start another sprint for {BAN_DAYS} days. You are
            told this again, in writing, before you launch.
          </li>
        </ul>
      </div>
    </div>
  );
}
