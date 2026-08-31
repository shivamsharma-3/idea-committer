import { z } from 'zod';
import { IntensityLevel, ScheduleType } from '@prisma/client';
import { isValidTimeZone } from './time';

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
});

export const commitmentSchema = z
  .string()
  .trim()
  .min(20, 'Be a little more specific - at least 20 characters.')
  .max(300, 'Keep your commitment under 300 characters.');

export const sprintSetupSchema = z
  .object({
    commitment: commitmentSchema,
    scheduleType: z.nativeEnum(ScheduleType),
    customDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    timezone: z.string().refine(isValidTimeZone, 'Unknown timezone.'),
    checkinMinute: z.number().int().min(0).max(1439),
    intensityLevel: z.nativeEnum(IntensityLevel),
    displayName: z.string().trim().min(1).max(60).optional(),
    antiCharityId: z.string().uuid(),
  })
  .refine(
    (value) => value.scheduleType !== ScheduleType.CUSTOM || value.customDays.length > 0,
    { message: 'Pick at least one day.', path: ['customDays'] },
  )
  .refine(
    (value) => value.intensityLevel !== IntensityLevel.PUBLIC || Boolean(value.displayName),
    { message: 'Public sprints need a display name.', path: ['displayName'] },
  );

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
