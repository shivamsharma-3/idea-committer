import { Seriousness } from '@prisma/client';
import { MAX_SPRINT_DAYS, MIN_SPRINT_DAYS, SERIOUSNESS } from './phases';

/**
 * The four onboarding answers, on their way across the magic-link round trip.
 *
 * They are captured on /begin before an account exists, so there is no sprint
 * to hold them. The L1Score row is the only thing that survives registration,
 * and `followUp` is its untyped pocket - which means every reader has to parse
 * it defensively rather than trusting a shape nothing enforces. That parsing
 * lives here, once, so the setup page and anything else that needs these
 * answers cannot disagree about what a malformed value means.
 */

export type Onboarding = {
  seriousness: Seriousness;
  dailyMinutes: number | null;
  targetDays: number | null;
};

/**
 * Returns null when this score did not come from onboarding at all - a library
 * idea scored straight off the grid, or a row written before /begin existed.
 * The caller falls back to asking, which is correct: a default silently
 * standing in for an answer nobody gave is worse than one more question.
 */
export function readOnboarding(value: unknown): Onboarding | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;

  const seriousness =
    typeof raw.seriousness === 'string' && raw.seriousness in SERIOUSNESS
      ? (raw.seriousness as Seriousness)
      : null;
  if (!seriousness) return null;

  const minutes = Number(raw.dailyMinutes);
  const days = Number(raw.targetDays);

  return {
    seriousness,
    dailyMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
    targetDays:
      Number.isFinite(days) && days > 0
        ? Math.min(MAX_SPRINT_DAYS, Math.max(MIN_SPRINT_DAYS, Math.round(days)))
        : null,
  };
}
