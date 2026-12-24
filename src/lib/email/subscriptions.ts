import { verifyPayload } from '../crypto';

export const subscriptions = {
  checkins: 'sprint reminders',
  daily: 'daily task emails',
  recovery: 'recovery and review emails',
  marketing: 'product updates',
};

export type Scope = keyof typeof subscriptions;

export function unsubscribeToken(token: string) {
  const payload = verifyPayload<{ uid: string; scope: Scope }>(token);
  return payload &&
    typeof payload.uid === 'string' &&
    payload.uid &&
    Object.hasOwn(subscriptions, payload.scope)
    ? payload
    : null;
}
