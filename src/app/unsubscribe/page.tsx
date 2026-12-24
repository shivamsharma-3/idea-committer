import { subscriptions, unsubscribeToken } from '@/lib/email/subscriptions';
import type { Metadata } from 'next';
import { UnsubscribeConfirm } from '@/components/unsubscribe-confirm';

export const metadata: Metadata = {
  title: 'Unsubscribe',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  const payload = typeof token === 'string' ? unsubscribeToken(token) : null;

  return (
    <div className="mx-auto w-full max-w-[34rem] px-6 py-20 sm:py-28">
      <UnsubscribeConfirm
        token={payload && token ? token : ''}
        label={payload ? subscriptions[payload.scope] : ''}
      />
    </div>
  );
}
