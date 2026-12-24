import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getNotifications } from '@/lib/notifications';
import { NotificationCenter } from '@/components/notification-controls';

export const metadata: Metadata = {
  title: 'Notifications',
  robots: { index: false, follow: false },
};

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/register?intent=returning');
  return <NotificationCenter initial={await getNotifications(user)} />;
}
