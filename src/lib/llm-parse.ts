import { z } from 'zod';

/**
 * Tolerant parsing helpers for model output.
 *
 * Four separate features have now been broken by the same failure: the model
 * returns substantively correct content in a slightly wrong shape, strict
 * validation rejects the whole batch, and the user sees a total failure while
 * good data sits in the response. It has cost us `resources` as bare strings,
 * an invented `PRODUCT` category, `name` and `description` merged into one
 * field, and "medium" where an enum wanted INTERMEDIATE.
 *
 * The rule that follows: **validate the substance strictly and the packaging
 * loosely.** A missing deliverable is a real failure. A lowercase enum is not.
 */

/**
 * An enum that accepts case, punctuation and common synonym variants, and
 * falls back rather than throwing.
 *
 * `synonyms` maps the words models actually reach for onto the values the
 * schema defines. Everything unrecognised becomes `fallback`, because one
 * mislabelled field should never cost the record it belongs to.
 */
export function looseEnum<T extends Record<string, string>>(
  values: T,
  fallback: T[keyof T],
  synonyms: Record<string, T[keyof T]> = {},
): z.ZodType<T[keyof T]> {
  const canonical = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const lookup = new Map<string, T[keyof T]>();
  for (const value of Object.values(values)) {
    lookup.set(canonical(value), value as T[keyof T]);
  }
  for (const [word, value] of Object.entries(synonyms)) {
    lookup.set(canonical(word), value);
  }

  return z.preprocess((value) => {
    if (typeof value !== 'string') return fallback;
    return lookup.get(canonical(value)) ?? fallback;
  }, z.nativeEnum(values)) as z.ZodType<T[keyof T]>;
}

/**
 * Parses an array item by item, keeping what validates and dropping what does
 * not, instead of failing the whole array on one bad element.
 *
 * `onDrop` receives the reason so callers can log what was lost - silently
 * discarding model output is how a quality problem becomes invisible.
 */
export function parseEach<S extends z.ZodTypeAny>(
  schema: S,
  items: unknown[],
  onDrop?: (reason: string, index: number) => void,
): Array<z.output<S>> {
  const kept: Array<z.output<S>> = [];

  items.forEach((item, index) => {
    const result = schema.safeParse(item);
    if (result.success) {
      kept.push(result.data);
      return;
    }
    onDrop?.(
      result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(' | '),
      index,
    );
  });

  return kept;
}

/** Difficulty words models use in place of the enum. */
export const DIFFICULTY_SYNONYMS = {
  easy: 'BEGINNER',
  simple: 'BEGINNER',
  low: 'BEGINNER',
  beginner: 'BEGINNER',
  medium: 'INTERMEDIATE',
  moderate: 'INTERMEDIATE',
  intermediate: 'INTERMEDIATE',
  hard: 'ADVANCED',
  difficult: 'ADVANCED',
  high: 'ADVANCED',
  advanced: 'ADVANCED',
  expert: 'ADVANCED',
} as const;
