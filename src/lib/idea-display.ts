import type {
  Budget,
  Difficulty,
  IdeaCategory,
  TimeToFirstDollar,
  UpfrontCost,
} from '@prisma/client';

/**
 * The one follow-up question the regenerate flow asks before trying again.
 * Deterministic rather than generated: it is a UI affordance, not content.
 */
export const REFINEMENT_PROMPT =
  'What was wrong with those? One sentence is enough: too hard, wrong area, not interesting, already tried something like it.';

// ---------------------------------------------------------------------------
// Display helpers, shared by library and generated cards
// ---------------------------------------------------------------------------

export const CATEGORY_LABEL: Record<IdeaCategory, string> = {
  SAAS: 'SaaS',
  CONTENT: 'Content',
  FREELANCE: 'Freelance',
  ECOMMERCE: 'E-commerce',
  TOOL: 'Tool',
  TEMPLATE: 'Template',
  SERVICE: 'Service',
  OTHER: 'Other',
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

export type AiBuildProfile = {
  stack: string;
  workflow: string;
  timeToPrototype: string;
  leverage: string;
};

export function getAiBuildProfile(category: IdeaCategory, skills: string[] = []): AiBuildProfile {
  const skillText = skills.join(' ').toLowerCase();

  if (category === 'SAAS' || skillText.includes('coding') || skillText.includes('full-stack')) {
    return {
      stack: 'Cursor + Next.js + Supabase',
      workflow: 'AI scaffolds data models, auth, and CRUD API routes; deploy on Vercel.',
      timeToPrototype: '24-48 hrs',
      leverage: '85% AI Scaffolding',
    };
  }
  if (category === 'TOOL') {
    return {
      stack: 'v0.dev + TypeScript + Tailwind',
      workflow: 'Generate responsive interactive components with turnkey LLM/API integration.',
      timeToPrototype: '12-24 hrs',
      leverage: '90% AI UI Generation',
    };
  }
  if (category === 'CONTENT') {
    return {
      stack: 'Claude 3.7 + Astro / Substack',
      workflow: 'AI synthesizes deep niche research, drafts editorial outlines & newsletters.',
      timeToPrototype: '6-12 hrs',
      leverage: '75% AI Synthesis',
    };
  }
  if (category === 'TEMPLATE') {
    return {
      stack: 'Figma AI / Notion + LemonSqueezy',
      workflow: 'AI scaffolds high-converting operating templates with instant checkout.',
      timeToPrototype: '1-2 days',
      leverage: '80% AI Generation',
    };
  }
  if (category === 'ECOMMERCE') {
    return {
      stack: 'Shopify + v0 + Klaviyo AI',
      workflow: 'AI generates high-converting storefront copy, product catalogs & email flows.',
      timeToPrototype: '2-3 days',
      leverage: '70% AI Automation',
    };
  }
  if (category === 'FREELANCE' || category === 'SERVICE') {
    return {
      stack: 'Claude + Make.com / n8n',
      workflow: 'Automate client onboarding, data transformation & scheduled deliverables.',
      timeToPrototype: '24 hrs',
      leverage: '80% Automation',
    };
  }
  return {
    stack: 'Cursor + Modern Web Stack',
    workflow: 'AI-assisted rapid prototype with turnkey deployment and automated testing.',
    timeToPrototype: '1-2 days',
    leverage: '80% AI Scaffolding',
  };
}

/**
 * Time to first revenue, and what it is NOT.
 *
 * This is a milestone inside a sprint, not the sprint's length, and the card
 * used to imply otherwise: it said "First dollar: under a week" next to a
 * button that produced a thirty-day plan. Somebody reading that has been told
 * two different things about the same idea on the same screen, and neither the
 * label nor the plan was wrong - the relationship between them was missing.
 *
 * So the label says when money can first arrive, and the card says the sprint
 * runs past it. Earning something in week one is the START of the work; the
 * rest of the plan is turning one payment into a thing that keeps taking them.
 */
export const TTFD_LABEL: Record<TimeToFirstDollar, string> = {
  UNDER_1_WEEK: 'Possible in week 1',
  ONE_TO_2_WEEKS: 'Week 1-2',
  TWO_TO_4_WEEKS: 'Week 2-4',
  ONE_MONTH_PLUS: 'After the first month',
};

/** The shortest sprint in which this idea's first payment is plausible. */
export const TTFD_MIN_DAYS: Record<TimeToFirstDollar, number> = {
  UNDER_1_WEEK: 7,
  ONE_TO_2_WEEKS: 14,
  TWO_TO_4_WEEKS: 30,
  ONE_MONTH_PLUS: 30,
};

export const COST_LABEL: Record<UpfrontCost, string> = {
  FREE: 'Free',
  UNDER_50: 'Under $50',
  UNDER_200: '$50-200',
  OVER_200: 'Over $200',
};

export const BUDGET_LABEL: Record<Budget, string> = {
  ZERO: '$0',
  UNDER_50: 'Under $50',
  UNDER_200: '$50-200',
  OVER_200: '$200+',
};
