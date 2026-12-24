import { z } from 'zod';
import { AUTH_INTENTS } from './auth-intent';
import { Budget, IntensityLevel, Pace, ProofType, ScheduleType, StallReason } from '@prisma/client';
import { isValidTimeZone } from './time';
import { EXPERIENCE_LEVELS } from './experience';

/** Request schemas. Every API route parses its body through one of these. */

export const ideaSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(20, 'Tell us a little more - at least 20 characters.')
    .max(500, 'Keep it under 500 characters.'),
  sessionId: z.string().min(8).max(64),
});

export const followUpRequestSchema = z.object({
  scoreId: z.string().uuid(),
  sessionId: z.string().min(8).max(64),
  triedBefore: z.boolean(),
  attempts: z.enum(['1-2', '3-5', '5+']).nullish(),
  furthestPoint: z.enum(['thought', 'research', 'started', 'halfway', 'almost']).nullish(),
});

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('That does not look like an email address.'),
  consentToCheckins: z.literal(true, {
    errorMap: () => ({ message: 'We need this to send your daily check-ins.' }),
  }),
  sessionId: z.string().min(8).max(64).optional(),
  scoreId: z.string().uuid().optional(),
  /// Which product they were trying to enter. See lib/auth-intent.ts.
  intent: z.enum(AUTH_INTENTS).optional(),
  returnPath: z.string().max(100).optional(),
});

export const commitmentSchema = z
  .string()
  .trim()
  .min(20, 'Be a little more specific - at least 20 characters.')
  .max(300, 'Keep your commitment under 300 characters.');

export const sprintSetupSchema = z
  .object({
    sprintId: z.string().uuid().optional(),
    commitment: commitmentSchema,
    scheduleType: z.nativeEnum(ScheduleType),
    customDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    timezone: z.string().refine(isValidTimeZone, 'Unknown timezone.'),
    checkinMinute: z.number().int().min(0).max(1439),
    intensityLevel: z.nativeEnum(IntensityLevel),
    displayName: z.string().trim().min(1).max(60).optional(),
    /*
     * Optional now. It only ever mattered for a paid sprint, which does not
     * exist - so a free sprint was being blocked on choosing a destination for
     * money that never moves. It is still accepted, because the column and the
     * upgrade path are both real.
     */
    antiCharityId: z.string().uuid().optional(),
    /** Required by the refine below when the mode is ACCOUNTABLE. */
    partnerEmail: z.string().trim().toLowerCase().email().max(160).optional(),
  })
  .refine((value) => value.scheduleType !== ScheduleType.CUSTOM || value.customDays.length > 0, {
    message: 'Pick at least one day.',
    path: ['customDays'],
  })
  .refine((value) => value.intensityLevel !== IntensityLevel.PUBLIC || Boolean(value.displayName), {
    message: 'Public sprints need a display name.',
    path: ['displayName'],
  })
  .refine(
    (value) => value.intensityLevel !== IntensityLevel.ACCOUNTABLE || Boolean(value.partnerEmail),
    { message: 'Accountable mode needs one person to invite.', path: ['partnerEmail'] },
  );

/**
 * The pace screen. Skills, hours and budget are asked here rather than in
 * setup because this is the first moment they change anything: they are what
 * the planner reads, and setup ran before there was a plan to shape.
 */
export const planRequestSchema = z.object({
  pace: z.nativeEnum(Pace),
  skills: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  dailyHours: z.number().int().min(1).max(16).nullable().default(null),
  budget: z.nativeEnum(Budget).nullable().default(null),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable().default(null),
});

export const proofSchema = z
  .object({
    proofType: z.nativeEnum(ProofType),
    content: z.string().trim().max(10_000).default(''),
    storageUrl: z.string().trim().url().max(600).nullable().default(null),
  })
  .refine((value) => value.content.length > 0 || value.storageUrl !== null, {
    message: 'Attach a link or describe what you did.',
    path: ['content'],
  })
  .refine(
    (value) =>
      value.proofType !== ProofType.URL || isHttpUrl(value.content) || value.storageUrl !== null,
    { message: 'That does not look like a link.', path: ['content'] },
  );

export const stuckSchema = z.object({
  blockDescription: z
    .string()
    .trim()
    .min(15, 'Say a bit more about what is blocking you - at least 15 characters.')
    .max(2000),
});

export const skipRequestSchema = z.object({
  reason: z.string().trim().min(15, 'Tell us what happened - at least 15 characters.').max(1000),
});

export const disputeSchema = z.object({
  argument: z.string().trim().min(20, 'Make the case in at least 20 characters.').max(2000),
});

export const quitSchema = z.object({
  reason: z.string().trim().min(10, 'One line is enough, but we do need one.').max(1000),
  confirm: z.literal(true, {
    errorMap: () => ({ message: 'Tick the box to confirm.' }),
  }),
  /**
   * What actually stopped them, bucketed. Optional, because refusing to let
   * somebody leave until they categorise themselves is a bad last screen.
   */
  blocker: z.nativeEnum(StallReason).optional(),
  /**
   * Whether they want to hear from people who have been past this point.
   * Opt-in, and it only ever produces a relayed email - never an introduction.
   */
  helpWanted: z.boolean().default(false),
});

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export const checkinResponseSchema = z.object({
  response: z
    .string()
    .trim()
    .min(1, 'Write something, even one word.')
    // Generous. PART 15 truncates for the model, stores the whole thing.
    .max(100_000),
});

export const coachRatingSchema = z.object({
  checkinId: z.string().uuid(),
  rating: z.union([z.literal(1), z.literal(-1)]),
});

export const finalCheckinSchema = z.object({
  completed: z.boolean(),
  accomplished: z.string().trim().min(1, 'Even one line is enough.').max(5000),
  learned: z.string().trim().max(5000).default(''),
  anythingElse: z.string().trim().max(5000).default(''),
});

export const smokeTestSchema = z.object({
  sprintId: z.string().uuid(),
  answer: z.enum(['YES', 'MAYBE', 'NO']),
});

export const reactionSchema = z.object({
  checkinId: z.string().uuid(),
  emoji: z.string().min(1).max(8),
});

export const reportSchema = z.object({
  subjectType: z.enum(['public_sprint', 'checkin']),
  subjectId: z.string().uuid(),
  reason: z.enum(['harassment', 'inaccurate', 'spam', 'other']),
  detail: z.string().trim().max(1000).optional(),
});

export const rewriteSchema = z.object({
  commitment: z.string().trim().min(5).max(500),
});
