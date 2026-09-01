import { z } from 'zod';

/**
 * How the builder actually builds.
 *
 * Deliberately separate from Prisma's `Difficulty`, which grades how hard an
 * *idea* is. The two were the same enum, which meant "this idea is for
 * beginners" and "this person is a beginner" were literally the same value -
 * fine until you need a level that has no counterpart on the idea side.
 *
 * NO_CODE_AI is that level. Someone who does not write code but ships real
 * things with AI tools is not a beginner: they are frequently faster than an
 * intermediate coder on exactly the work this product hands out - landing
 * pages, scrapers, integrations, copy, small apps - and much slower on
 * anything needing debugging, infrastructure, or a real data model. Grading
 * them as "beginner" produced plans that were both patronising and wrong.
 *
 * This lives in TypeScript rather than the database because experience is
 * stored inside `L1Score.followUp` (Json) and `Sprint`'s own JSON context, so
 * adding a level needs no migration.
 */

export const EXPERIENCE_LEVELS = [
  'NO_CODE_AI',
  'BEGINNER',
  'INTERMEDIATE',
  'ADVANCED',
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const experienceSchema = z.enum(EXPERIENCE_LEVELS);

export const EXPERIENCE_LABEL: Record<ExperienceLevel, string> = {
  NO_CODE_AI: 'I build with AI, not code',
  BEGINNER: 'Beginner coder',
  INTERMEDIATE: 'Intermediate coder',
  ADVANCED: 'Advanced coder',
};

export const EXPERIENCE_HELP: Record<ExperienceLevel, string> = {
  NO_CODE_AI:
    'You ship things using AI tools and no-code, and you would rather not open an editor.',
  BEGINNER: 'You can follow a tutorial and change what it produces.',
  INTERMEDIATE: 'You can build a working app on your own and get unstuck without help.',
  ADVANCED: 'You have shipped and maintained real software for other people.',
};

/**
 * What the planner needs to know about each level: what it can be asked to do,
 * and what will strand it. Fed to the model verbatim rather than left implicit,
 * because "beginner" alone gets interpreted as "slow at everything".
 */
export const EXPERIENCE_BRIEF: Record<ExperienceLevel, string> = {
  NO_CODE_AI:
    'Builds with AI and no-code tools, does not write code by hand. Fast at: landing pages, ' +
    'copy, design, automations, integrations, simple apps, anything an AI can scaffold and ' +
    'they can then edit. Slow or blocked at: debugging a stack trace, custom backends, ' +
    'databases beyond a spreadsheet, anything needing a terminal. Give tasks in terms of the ' +
    'outcome and name an AI or no-code tool that produces it. Never assign a task whose only ' +
    'route is writing code from scratch.',
  BEGINNER:
    'Can follow documentation and modify generated code, but loses hours to errors. Keep ' +
    'individual tasks to one concept each, and prefer managed services over anything ' +
    'self-hosted.',
  INTERMEDIATE:
    'Ships working software independently. Can be given a task described by its outcome ' +
    'rather than its steps.',
  ADVANCED:
    'Has shipped and maintained production software. Do not explain fundamentals or pad ' +
    'estimates; the risk here is boredom and scope creep, not capability.',
};

/** Whether the plan should avoid hand-written code entirely. */
export function avoidsCode(level: ExperienceLevel | null | undefined): boolean {
  return level === 'NO_CODE_AI';
}
