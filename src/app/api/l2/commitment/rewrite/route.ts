import { enforceRateLimit, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { rewriteSchema } from '@/lib/validation';
import { chatText } from '@/lib/openai';
import { env } from '@/lib/env';
import { BASE_CONTRACT, checkLanguage } from '@/lib/tone';

export const runtime = 'nodejs';

/**
 * Step 1's "make this more specific" helper.
 *
 * It only ever offers a rephrasing. It never changes the ambition, never adds a
 * goal the person did not state, and the UI keeps "Keep mine" as an equal
 * choice - the commitment has to stay theirs or the whole thing is hollow.
 */
const SYSTEM = `${BASE_CONTRACT}

You rewrite a 30-day commitment so that it is specific and checkable, without changing what the person actually wants to do.

Rules:
- Keep their subject matter, their scope and their ambition exactly as stated. Never make it bigger or smaller.
- Add specificity only where it is implied: a concrete deliverable, a countable quantity, a definition of done.
- Never invent details they did not imply. If something is genuinely unspecified, phrase it so they can fill it in.
- One sentence, under 300 characters, starting with a verb or with "By the end I will have". Never name a day number: sprints run 7 to 45 days and the person has already chosen theirs.
- No praise, no commentary, no options list.

Reply with the rewritten commitment only. No quotes, no preamble.`;

export const POST = handler(async (req) => {
  await requireUser();

  const limited = await enforceRateLimit(req, 'commitment_rewrite', 12, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, rewriteSchema);
  if (!parsed.ok) return parsed.response;

  const suggestion = await chatText({
    model: env.coachModel,
    system: SYSTEM,
    user: parsed.data.commitment,
    temperature: 0.3,
    maxTokens: 140,
    timeoutMs: 12_000,
  });

  if (!suggestion || !checkLanguage(suggestion).ok) {
    // No suggestion is a fine outcome. The field already holds their own words.
    return ok({ suggestion: null });
  }

  return ok({ suggestion: suggestion.replace(/^["']|["']$/g, '').slice(0, 300) });
});
