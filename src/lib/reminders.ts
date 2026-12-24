import type { User } from '@prisma/client';
import { isQuietHours, QUIET_END_MINUTE, zonedParts, zonedTimeToUtc } from './time';

type Preferences = Pick<
  User,
  'dailyOptOut' | 'recoveryOptOut' | 'marketingOptOut' | 'remindersMutedUntil'
>;

export function canRemind(user: Preferences, kind: 'daily' | 'recovery', now: Date) {
  if (user.remindersMutedUntil && user.remindersMutedUntil > now) return false;
  return kind === 'daily' ? !user.dailyOptOut : !(user.recoveryOptOut ?? user.marketingOptOut);
}

// Find the first local delivery slot on or after opening, even across a DST change.
// Early morning and late evening openings both roll forward to 07:00.
export function reminderAt(opening: Date, zone: string, minute: number | null) {
  if (minute === null && !isQuietHours(opening, zone)) return opening;
  const { year, month, day } = zonedParts(opening, zone);
  const slot = minute ?? QUIET_END_MINUTE;
  const today = zonedTimeToUtc(year, month, day, slot, zone);
  return today < opening ? zonedTimeToUtc(year, month, day + 1, slot, zone) : today;
}

export const DELIVERY_WINDOW = 120 * 60_000;

export function inDeliveryWindow(now: Date, target: Date, deadline: Date | null, zone: string) {
  return (
    now >= target &&
    now.getTime() - target.getTime() < DELIVERY_WINDOW &&
    (!deadline || now < deadline) &&
    !isQuietHours(now, zone)
  );
}
