import { z } from 'zod';
import {
  Difficulty,
  IdeaCategory,
  TimeToFirstDollar,
  UpfrontCost,
  type Budget,
} from '@prisma/client';
import { chatJson } from './openai';
import { env } from './env';
import { BASE_CONTRACT } from './tone';
import { DIFFICULTY_SYNONYMS, looseEnum, parseEach } from './llm-parse';

/**
 * Tab B: "Find Your Perfect Idea".
 *
 * Generated ideas are shaped like library ideas so the card component and the
 * scoring path do not need to know the difference. They are NOT written to
 * IdeaLibrary — the library is curated and carries real validation sources,
 * and a model-generated idea has neither. Generated ideas are held on the
 * preference row until the user picks one, at which point the sprint stores
 * the text directly.
 */

export type IdeaAnswers = {
  skills: string[];
  dailyHours: number;
  budget: Budget;
  enjoys: string;
  problemFocus?: string;
};

export type GeneratedIdea = {
  name: string;
  description: string;
  category: IdeaCategory;
  difficulty: Difficulty;
  timeToFirstDollar: TimeToFirstDollar;
  upfrontCost: UpfrontCost;
  requiredSkills: string[];
  /** How this was validated in the wild, in the model's own words. */
  validation: string;
  /** The "Why this fits you" block, tied to their actual answers. */
  whyThisFits: string;
  firstStep: string;
};

/**
 * The model drifts on shape as reliably as it drifts on enums: it collapses
 * `name` and `description` into a single `idea` string, or titles the field
 * `title`. The prose in all of those cases is good; only the packaging is
 * wrong. Reshape before validating.
 */
function reshapeIdea(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const raw = { ...(value as Record<string, unknown>) };

  if (typeof raw.name !== 'string') {
    const merged = raw.idea ?? raw.title ?? raw.summary;
    if (typeof merged === 'string') {
      // First sentence becomes the name, the rest the description.
      const split = merged.match(/^(.{10,110}?[.!?])\s+(.*)$/s);
      if (split) {
        raw.name = split[1]!.replace(/[.]$/, '').trim();
        raw.description ??= split[2]!.trim();
      } else {
        raw.name = merged.slice(0, 110).trim();
        raw.description ??= merged.trim();
      }
    }
  }

  if (typeof raw.description !== 'string' && typeof raw.name === 'string') {
    raw.description = raw.name;
  }

  return raw;
}

const ideaSchema = z.preprocess(reshapeIdea, z.object({
  name: z.string().min(3).max(120),
  description: z.string().min(20).max(400),
  category: looseEnum(IdeaCategory, IdeaCategory.OTHER),
  difficulty: looseEnum(Difficulty, Difficulty.INTERMEDIATE, DIFFICULTY_SYNONYMS),
  timeToFirstDollar: looseEnum(TimeToFirstDollar, TimeToFirstDollar.TWO_TO_4_WEEKS),
  upfrontCost: looseEnum(UpfrontCost, UpfrontCost.FREE),
  requiredSkills: z.array(z.string().max(40)).max(8).catch([]).default([]),
  validation: z.string().min(15).max(400),
  whyThisFits: z.string().min(20).max(500),
  firstStep: z.string().min(10).max(300),
}));

/**
 * Parsed per idea rather than as a block. One malformed entry costs that
 * entry, never the whole set.
 */
const responseSchema = z
  .object({ ideas: z.array(z.unknown()).max(8) })
  .transform(({ ideas }) =>
    parseEach(ideaSchema, ideas, (reason, index) => {
      if (process.env.LLM_DEBUG) console.error(`[ideas] dropped ${index}: ${reason}`);
    }),
  )
  // Two usable ideas is a thin but honest result. Fewer is a failure.
  .refine((ideas) => ideas.length >= 2, 'not enough usable ideas');

const SYSTEM = `${BASE_CONTRACT}

You suggest concrete, buildable business ideas for one specific person, based on what they told you.

Each idea must be:
- Buildable solo, start to revenue, in 14-45 days at their stated hours.
- Genuinely matched to the skills they listed. Do not suggest a coding product to someone who listed only writing and design.
- Within their stated budget. If they said zero, every idea must be startable free.
- Specific enough to act on. "A SaaS tool" is a failure. "A Chrome extension that strips tracking parameters from URLs before you paste them, sold once at $12" is correct.

For "validation", describe the real-world evidence this category works: the kind of product, where people like this sell it, roughly what they charge. Be concrete but do not fabricate named people, specific revenue figures, or URLs. If you are not confident a specific product exists, describe the pattern instead of naming a company.

For "whyThisFits", reference their actual answers explicitly: the skills they named, the hours they have, the budget they set, the thing they said they enjoy.

For "firstStep", give the single concrete thing they would do on day one.

Give 3 to 5 ideas, varied in category and difficulty. At least one should be easier than the others.

Return JSON in EXACTLY this shape. Every field is required on every idea. Use the literal enum values given, not your own wording, and never merge "name" and "description" into one field:

{"ideas":[{
  "name": "short product name, under 12 words",
  "description": "what it is and who buys it, 1-2 sentences",
  "category": "SAAS" | "CONTENT" | "FREELANCE" | "ECOMMERCE" | "TOOL" | "TEMPLATE" | "SERVICE" | "OTHER",
  "difficulty": "BEGINNER" | "INTERMEDIATE" | "ADVANCED",
  "timeToFirstDollar": "UNDER_1_WEEK" | "ONE_TO_2_WEEKS" | "TWO_TO_4_WEEKS" | "ONE_MONTH_PLUS",
  "upfrontCost": "FREE" | "UNDER_50" | "UNDER_200" | "OVER_200",
  "requiredSkills": ["skill", "skill"],
  "validation": "the real-world evidence this works",
  "whyThisFits": "why it suits this person specifically",
  "firstStep": "the one concrete thing to do on day one"
}]}`;

function describeAnswers(answers: IdeaAnswers, avoid: string[]): string {
  const lines = [
    `SKILLS: ${answers.skills.join(', ') || 'not stated'}`,
    `HOURS PER DAY: ${answers.dailyHours}`,
    `BUDGET: ${answers.budget}`,
    `ENJOYS: ${answers.enjoys}`,
  ];
  if (answers.problemFocus) lines.push(`PROBLEM OR AUDIENCE THEY CARE ABOUT: ${answers.problemFocus}`);
  if (avoid.length) {
    lines.push(
      `ALREADY SUGGESTED, DO NOT REPEAT OR LIGHTLY RESKIN: ${avoid.join('; ')}`,
    );
  }
  return lines.join('\n');
}

export async function generateIdeas(
  answers: IdeaAnswers,
  options: { avoid?: string[]; refinement?: string } = {},
): Promise<GeneratedIdea[] | null> {
  const user = [
    describeAnswers(answers, options.avoid ?? []),
    options.refinement ? `THEY REFINED THE BRIEF: ${options.refinement}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await chatJson(
    {
      model: env.summaryModel,
      system: SYSTEM,
      user,
      maxTokens: 3000,
      temperature: 0.8,
      timeoutMs: 60_000,
    },
    (value) => {
      const result = responseSchema.safeParse(value);
      if (!result.success) {
        console.error('[ideas] no usable ideas in response');
        return null;
      }
      return result.data;
    },
  );

  return parsed ?? null;
}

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

/**
 * Rolls raw quit reasons up into the "Lost motivation (3)" display.
 * Buckets are matched on the stored category first, then on keywords.
 */
const BUCKETS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Lost motivation', pattern: /\b(motivat|bored|lost interest|gave up|could not be bothered)\b/i },
  { label: 'No users', pattern: /\b(no users|no customers|nobody|no traction|no sign ?ups|no interest)\b/i },
  { label: 'Too hard', pattern: /\b(too hard|too difficult|over my head|stuck|could not figure)\b/i },
  { label: 'Life got busy', pattern: /\b(busy|work|job|family|time|life)\b/i },
  { label: 'Wrong idea', pattern: /\b(wrong idea|bad idea|pivot|changed my mind|realised)\b/i },
];

export function bucketQuitReasons(
  reasons: Array<{ reason: string; category: string | null }>,
): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();

  for (const { reason, category } of reasons) {
    const label =
      category ?? BUCKETS.find((bucket) => bucket.pattern.test(reason))?.label ?? 'Other';
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}
