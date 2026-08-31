import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/register-form';
import { getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Start your sprint',
  robots: { index: false, follow: false },
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ score?: string }>;
}) {
  // Someone already signed in does not need to ask for another link.
  const user = await getCurrentUser();
  if (user) redirect('/dashboard');

  const { score } = await searchParams;

  return (
    <div className="mx-auto w-full max-w-measure border-x px-4 py-16 sm:px-6 sm:py-24">
      <p className="eyebrow">Registration</p>
      <h1 className="display mt-5 text-[clamp(2.25rem,7vw,3.5rem)]">Start your sprint</h1>
      <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
        A plan with a deliverable attached to every day, proof required before the next one
        unlocks, and a fixed end date. Free, and there is no card at any point.
      </p>

      <div className="mt-10">
        <RegisterForm scoreId={score} />
      </div>

      <div className="mt-12 border-t pt-8">
        <ul className="max-w-[52ch] space-y-3 text-[0.875rem] leading-relaxed text-muted-foreground">
          <li>No password. You sign in with a link each time.</li>
          <li>Private by default. You choose who can see your progress before you start.</li>
          <li>Three skips across the whole sprint. Emergencies are approved without questions.</li>
          <li>
            Quitting after you launch means you cannot start another sprint for 90 days. You are
            told this again, in writing, before you launch.
          </li>
        </ul>
      </div>
    </div>
  );
}
