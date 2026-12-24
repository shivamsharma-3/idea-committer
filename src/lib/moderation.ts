import { ModerationState, SprintStatus } from '@prisma/client';
import { prisma } from './prisma';
import { moderate, moderateWithGuard } from './openai';
import { env } from './env';
import { crisisMessage } from './crisis';
import { track } from './analytics';

/**
 * PART 8. Two separate concerns share one entry point:
 *
 *  - Content moderation: hate / harassment / sexual / violence. Flagged text is
 *    held for human review and is not displayed.
 *  - The self-harm protocol: a different code path entirely. It never holds
 *    content, never hides the user's own words from them, and always responds
 *    immediately with a human-written message plus local crisis resources.
 *
 * When the moderation API is unreachable we fail closed for *public* surfaces
 * (hold for review) and open for private ones, because silently swallowing a
 * private check-in would break the loop the product depends on.
 */

export type ModerationOutcome = {
  flagged: boolean;
  selfHarm: boolean;
  categories: string[];
  /** True when the API was unreachable and we guessed. */
  degraded: boolean;
};

const SELF_HARM_KEYS = ['self-harm', 'self_harm', 'selfharm'];

// Belt and braces for the one category where a missed detection is unacceptable
// and the API might be down. Intentionally broad; a false positive here costs
// one gentle message with a helpline in it.
const SELF_HARM_FALLBACK =
  /\b(kill myself|killing myself|end my life|ending my life|take my own life|want to die|wanna die|better off dead|suicidal|suicide|self ?harm|hurt myself|hurting myself|cut myself|no reason to live|don'?t want to be here anymore)\b/i;

export async function moderateText(
  text: string,
  opts: { surface: 'private' | 'public' } = { surface: 'private' },
): Promise<ModerationOutcome> {
  const heuristicSelfHarm = SELF_HARM_FALLBACK.test(text);

  /**
   * Two classifiers, tried in order, then the keyword net.
   *
   *  1. OpenAI's /moderations, when a key for it exists. Purpose-built,
   *     free of charge, and the most accurate of the three.
   *  2. Llama Guard, which runs on a free tier and carries a real
   *     "S11: self-harm" category. This is what keeps the self-harm protocol
   *     working for a deployment with no OpenAI account at all.
   *  3. SELF_HARM_FALLBACK below, which is deliberately broad.
   *
   * The keyword net runs regardless and can only ever add a flag, never
   * remove one, so a classifier that misses obvious phrasing cannot override
   * it.
   */
  const result =
    (await moderate(text)) ?? (env.guardEnabled ? await moderateWithGuard(text) : null);

  if (!result) {
    return {
      flagged: opts.surface === 'public' ? true : heuristicSelfHarm,
      selfHarm: heuristicSelfHarm,
      categories: heuristicSelfHarm
        ? ['self-harm']
        : opts.surface === 'public'
          ? ['unverified']
          : [],
      degraded: true,
    };
  }

  const categories = Object.entries(result.categories)
    .filter(([, active]) => active)
    .map(([name]) => name);

  const selfHarm =
    heuristicSelfHarm || categories.some((c) => SELF_HARM_KEYS.some((key) => c.startsWith(key)));

  return {
    flagged: result.flagged || selfHarm,
    selfHarm,
    categories,
    degraded: false,
  };
}

/** Records a flag for the admin review queue. Returns the state to store. */
export async function holdForReview(args: {
  subjectType: string;
  subjectId: string;
  categories: string[];
  excerpt: string;
}): Promise<ModerationState> {
  await prisma.moderationFlag.create({
    data: {
      subjectType: args.subjectType,
      subjectId: args.subjectId,
      categories: args.categories,
      excerpt: args.excerpt.slice(0, 500),
    },
  });
  return ModerationState.PENDING;
}

/**
 * The self-harm protocol. Non-negotiable, and ordered so that the user gets a
 * response even if the alerting or the pause fails.
 */
export async function runSelfHarmProtocol(args: {
  userId: string;
  sprintId?: string | null;
  taskId?: string | null;
  categories: string[];
  countryCode?: string | null;
}): Promise<{ response: string; incidentId: string | null }> {
  const response = crisisMessage(args.countryCode);

  let incidentId: string | null = null;
  try {
    const incident = await prisma.safetyIncident.create({
      data: {
        userId: args.userId,
        sprintId: args.sprintId ?? null,
        taskId: args.taskId ?? null,
        categories: args.categories,
        countryCode: args.countryCode ?? null,
      },
    });
    incidentId = incident.id;
  } catch (error) {
    console.error('[safety] failed to record incident');
  }

  // Pause, never fail. The sprint keeps its data, its day count and its
  // plan; PAUSED is the one status that carries no consequence attached.
  if (args.sprintId) {
    try {
      await prisma.sprint.update({
        where: { id: args.sprintId },
        data: { status: SprintStatus.PAUSED },
      });
    } catch (error) {
      console.error('[safety] failed to pause sprint');
    }
  }

  await track('safety_incident', {
    userId: args.userId,
    sprintId: args.sprintId ?? null,
    props: { categories: args.categories },
  });

  // Page the on-call human. Imported lazily to avoid a circular import with
  // the email layer, which itself moderates outbound copy.
  try {
    const { sendSafetyAlert } = await import('./email/client');
    const accepted = await sendSafetyAlert({
      userId: args.userId,
      incidentId,
      sprintId: args.sprintId ?? null,
      categories: args.categories,
    });
    if (!accepted) {
      console.error('[safety] no alert delivery confirmed');
    } else if (incidentId) {
      await prisma.safetyIncident.update({
        where: { id: incidentId },
        data: { notifiedAt: new Date() },
      });
    }
  } catch (error) {
    console.error('[safety] failed to alert on-call');
  }

  if (!env.safetyAlertEmails.length) {
    console.error('[safety] SAFETY_ALERT_EMAILS is not configured - nobody was paged');
  }

  return { response, incidentId };
}
