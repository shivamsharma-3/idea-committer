import type { Metadata } from 'next';
import { RegisterForm } from '@/components/register-form';

export const metadata: Metadata = {
  title: 'Link expired',
  robots: { index: false, follow: false },
};

const REASONS: Record<string, string> = {
  expired: 'That link was more than an hour old, so it stopped working.',
  used: 'That link had already been used. They work once each.',
  not_found: 'We could not find that link. It may have been copied incompletely.',
  banned: 'That account is closed.',
};

export default async function LinkExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const explanation = REASONS[reason ?? ''] ?? REASONS.not_found;

  return (
    <div className="mx-auto w-full max-w-[34rem] px-6 py-20 sm:py-28">
      <h1 className="display text-[1.75rem]">Need a new link</h1>
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
        {explanation} Nothing is lost — put your email in below and we will send another.
      </p>

      <div className="mt-9">
        <RegisterForm />
      </div>
    </div>
  );
}
