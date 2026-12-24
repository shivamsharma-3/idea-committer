import type { User } from '@prisma/client';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { getNotifications } from '@/lib/notifications';

export async function NotificationLink({ user }: { user: User }) {
  const { unread } = await getNotifications(user);
  return (
    <Link
      href="/notifications"
      aria-label={unread ? 'Notifications, ' + unread + ' unread' : 'Notifications'}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
    >
      <Bell className="size-4" aria-hidden />
      <span>Notifications</span>
      {unread > 0 && (
        <span className="rounded-full bg-primary px-1.5 text-xs leading-5 text-primary-foreground">
          {unread}
        </span>
      )}
    </Link>
  );
}
