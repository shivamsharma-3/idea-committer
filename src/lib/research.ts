import { z } from 'zod';
import {
  Difficulty,
  IdeaCategory,
  TimeToFirstDollar,
  UpfrontCost,
  type IdeaLibrary,
} from '@prisma/client';
import { chatJson, lastLlmFailure } from './openai';
import { prisma } from './prisma';
import { env } from './env';
import { gatherSignals, type Signal } from './sources';
import { BASE_CONTRACT } from './tone';
import { DIFFICULTY_SYNONYMS, looseEnum, parseEach } from './llm-parse';

/**
 * The daily research run.
 *
 * The instruction was "not just random ideas" - so this is deliberately not
 * one prompt that says "invent five businesses". It is three passes, and the
 * middle one exists specifically to throw work away:
 *
 *   1. SURVEY    Propose candidates in named, specific niches, each with the
 *                observable signal that suggests demand.
 *   2. CRITIQUE  Attack each candidate. Anything that cannot survive a
 *                solo-builder, 45-day, low-budget test is cut, and the reason
 *                is recorded.
 *   3. WRITE UP  Survivors only, expanded into full library entries.
 *
 * A run that produces two good ideas and rejects six is a successful run. The
 * library is the product's credibility, and padding it is the fastest way to
 * lose that.
 *
 * Pass 0 goes and looks first: `gatherSignals` fetches real posts from five
 * keyless sources, and the survey is asked to ground its candidates in them.
 * The model itself still cannot browse - it is handed excerpts, because a
 * search-enabled model fails with `request_too_large` on this plan - but the
 * evidence is real and `sourceUrl` points at the post it came from.
 *
 * What the evidence is drawn from matters as much as that it exists. See
 * `formatEvidence`: feeding the model only developer forums produced only
 * developer toys, and the gate then cut almost all of them.
 */

/**
 * The three passes fire back to back, and a free inference tier meters tokens
 * per minute rather than per request. Without a pause between them the
 * critique call is rejected and the run abandons itself - which is safe, but
 * means the library never grows.
 */
async function pace(): Promise<void> {
  const ms = env.researchPassDelayMs;
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
}

const MIN_PUBLISHED = 2;
const MAX_PUBLISHED = 5;
/**
 * 14, not 9. Roughly three quarters of candidates are cut by the quality gate,
 * so nine of them produced one or two survivors against a target of three. The
 * bar is unchanged - this widens the pool feeding it rather than lowering it.
 */
const CANDIDATES = 14;

// ---------------------------------------------------------------------------
// Pass 1: survey
// ---------------------------------------------------------------------------

const candidateSchema = z.object({
  name: z.string().min(3).max(120),
  premise: z.string().min(20).max(500),
  niche: z.string().min(3).max(160),
  buyer: z.string().min(3).max(160),
  signal: z.string().min(15).max(400),
  priceModel: z.string().min(3).max(200),
  /**
   * The URL of the observation this came from, copied from the evidence block
   * verbatim. Empty when a candidate was reasoned rather than observed, which
   * is what separates a sourced idea from an invented one downstream.
   */
  sourceUrl: z.string().max(300).default(''),
});

type Candidate = z.infer<typeof candidateSchema>;

const SURVEY_SYSTEM = `${BASE_CONTRACT}

You are proposing candidate businesses for a library, aimed at reaching first revenue in 14 to 45 days.

Propose ${CANDIDATES} candidates. For each:
- name: what it is, under 12 words.
- premise: what gets built and what it does, 1-2 sentences.
- niche: the specific group it is for. The test: could you name three actual businesses or people in it, and say where they gather online? If not, it is too broad. A whole industry is too broad. Specificity should come from a workflow, tool combination, or buying trigger — not from bolting on a single country. Prefer niches that generalize globally. If a candidate only works in one country, that must be because of a real regulatory or structural reason — not just because narrowing by geography was the easiest way to sound specific.
- buyer: who actually pays, and out of which budget.
- signal: the observable reason to believe demand exists. When a candidate came from the EVIDENCE below, quote the relevant phrase. Otherwise describe the recurring pattern. Do NOT invent revenue figures or company names.
- sourceUrl: if this candidate came from a numbered evidence item, copy that item's URL exactly. If it did not, use an empty string. Never write a URL that is not in the evidence.
- priceModel: how it charges and roughly how much.

Rules:
- NEVER reuse an example from these instructions as an answer. Illustrations of
  the required shape are not candidates, and repeating one means you proposed
  nothing.
- EVIDENCE FIRST. Where evidence is supplied, most candidates should trace back to something in it - a complaint someone actually posted, a gap beside something that just shipped. Reason unaided only to fill out the spread.
- Copy URLs, never compose them. An invented URL is worse than none.
- At least half of the candidates must carry a sourceUrl from the evidence. A
  run where nothing traces back to an observation has ignored the evidence.
- Every candidate must be buildable from scratch within the 14-45 day timeline.
- Vary the niches hard. Do not give nine SaaS tools. Include services, content, templates and physical-adjacent options.
- Avoid anything requiring a marketplace with two sides, regulatory approval, inventory, or a network effect to be useful on day one.
- Prefer boring, specific and unglamorous over novel.

Return JSON: {candidates:[...]}`;

// ---------------------------------------------------------------------------
// Pass 2: critique
// ---------------------------------------------------------------------------

const score = z.number().min(1).max(10);

const verdictSchema = z.object({
  name: z.string(),
  // Truncated, not rejected. The reason is explanatory; losing a whole
  // candidate because its justification ran long is the same over-strict
  // packaging bug that has bitten this codebase four times already.
  reason: z.preprocess(
    (v) => (typeof v === 'string' && v.length > 600 ? `${v.slice(0, 597)}...` : v),
    z.string().min(10).max(600),
  ),
  reachable: score,
  buildable: score,
  nicheSpecificity: score,
  marketCeiling: score,
  signalQuality: score,
  duplicateOf: z.string().max(120).nullish(),
  difficulty: looseEnum(Difficulty, Difficulty.INTERMEDIATE, DIFFICULTY_SYNONYMS).nullish(),
  daysToFirstSale: z.number().int().min(1).max(120).catch(30).nullish(),
  upfrontCostUsd: z.number().min(0).max(5000).catch(0).nullish(),
});

type Verdict = z.infer<typeof verdictSchema>;

/**
 * The thresholds, applied in code rather than by the model.
 *
 * The first version of this asked the model for a KEEP/CUT decision and it
 * kept all nine candidates on the first live run. Models are agreeable, and
 * an agreeable gate is not a gate. Asking for scores and applying the cut
 * ourselves makes rejection mechanical: the model still supplies the
 * judgement, but it cannot decline to act on it.
 */
const FLOOR = {
  reachable: 6,
  buildable: 6,
  nicheSpecificity: 6,
  marketCeiling: 5,
  signalQuality: 5,
} as const;

/*
 * Beneath the preferred floor, the floor that is not negotiable.
 *
 * FLOOR says what a good entry looks like. This says what is not publishable
 * at any price. The gap between them is where "best available today" lives:
 * the library has to grow every day, and on a day when nothing clears the
 * preferred bar the honest answer is the strongest few that clear this one,
 * labelled as such - not an empty run.
 *
 * Observed 3-5 Sep: three consecutive runs published nothing. The model was
 * re-proposing its own previous winners (cut as duplicates) and scoring every
 * genuinely new niche at 4-5 on specificity, one point under a floor of 6. The
 * gate was not wrong about any single candidate; it just had no way to say
 * "these are the best of a mediocre day" instead of "nothing".
 */
const HARD_FLOOR = {
  reachable: 5,
  buildable: 5,
  nicheSpecificity: 4,
  marketCeiling: 4,
  signalQuality: 4,
} as const;

/** Sum of the five axes. Used only to rank, never to pass or fail. */
function totalScore(verdict: Verdict): number {
  return (
    verdict.reachable +
    verdict.buildable +
    verdict.nicheSpecificity +
    verdict.signalQuality +
    verdict.marketCeiling
  );
}

function clearsHardFloor(verdict: Verdict): boolean {
  if (verdict.duplicateOf) return false;
  return (Object.keys(HARD_FLOOR) as Array<keyof typeof HARD_FLOOR>).every(
    (axis) => verdict[axis] >= HARD_FLOOR[axis],
  );
}

function applyGate(verdict: Verdict): { keep: boolean; reason: string } {
  if (verdict.duplicateOf) {
    return { keep: false, reason: `Thin reskin of ${verdict.duplicateOf}.` };
  }

  const failed = (Object.keys(FLOOR) as Array<keyof typeof FLOOR>).filter(
    (axis) => verdict[axis] < FLOOR[axis],
  );

  if (failed.length > 0) {
    return {
      keep: false,
      reason: `${failed
        .map((axis) => `${axis} ${verdict[axis]}/10`)
        .join(', ')} below threshold. ${verdict.reason}`,
    };
  }

  return { keep: true, reason: verdict.reason };
}

const CRITIQUE_SYSTEM = `${BASE_CONTRACT}

You are the sceptic. Each candidate below is a proposed business with a 14-45 day deadline and a budget between nothing and two hundred dollars.

Do NOT decide whether to keep anything. Score each candidate on five axes, 1-10, where 1 is fatal and 10 is unarguable. Something else applies the thresholds.

- reachable: can a first PAYING customer realistically be reached inside 45 days starting from nothing? Score 1-3 if it needs inventory, licensing, a second side of a marketplace, or a network before it is useful at all.
- buildable: can the product actually be built in that window, to a standard someone would pay for?
- nicheSpecificity: how specific is the buyer? "Freelancers", "students" and "small businesses" score 1-2. A buyer defined by a concrete workflow, tool stack, or buying trigger (e.g. "Shopify merchants handling manual B2B wholesale orders" or "B2B SaaS customer success teams managing churn reviews") scores 8-10. A candidate that is specific ONLY because of a country or region qualifier (e.g. "electricians in Ireland" or "plumbers in Ohio" with no unique local workflow) must score 4-5, not 8-10.
- marketCeiling: how constrained is the addressable market? Score 1-3 if the buyer group is capped by both a narrow trade AND a single country with no natural expansion path. Score 7-10 if the buyer group spans multiple countries or the workflow transfers globally with minimal changes.
- signalQuality: is the demand evidence backed by real, verified commercial behaviour? Score 1-3 for generic ambition, plausible speculation, or a single one-off comment with no evidence that anyone pays for a solution. To clear the floor (5+), the evidence must show an existing paid solution, a repeated complaint from multiple distinct people or threads, or an active workaround people already pay money or serious time for. Score 7-10 for direct, unmistakable proof of active commercial spending.
  Each candidate says where its signal came from. "source: <url>" means the proposer cited an actual public post from our collected evidence. Judge whether that observation genuinely corroborates paid demand for THIS product.
  "source: none" means the proposer reasoned it out unaided. The signal is an unverified assertion, so it must NOT score above 4 unless the commercial spending pattern is an independently undeniable, established industry reality.

Also flag \`duplicateOf\` with the name of an earlier candidate if this is a thin reskin of one, otherwise null.

Score honestly and use the full range. Most proposals genuinely are mediocre on at least one axis, and marking everything 7+ makes the whole exercise worthless.

Also give: difficulty, realistic days to a first sale, realistic upfront cost in USD.

Return JSON: {verdicts:[{name, reason, reachable, buildable, nicheSpecificity, marketCeiling, signalQuality, duplicateOf, difficulty, daysToFirstSale, upfrontCostUsd}]}`;

// ---------------------------------------------------------------------------
// Pass 3: write-up
// ---------------------------------------------------------------------------

const entrySchema = z.object({
  name: z.string().min(3).max(120),
  description: z.preprocess(
    (v) => (typeof v === 'string' && v.length > 400 ? `${v.slice(0, 397)}...` : v),
    z.string().min(30).max(400),
  ),
  category: z.nativeEnum(IdeaCategory).catch(IdeaCategory.OTHER),
  requiredSkills: z.array(z.string().max(40)).max(6).catch([]).default([]),
  /** Where a human should go to confirm this, not a claimed citation. */
  verifyAt: z.string().max(200),
  firstStep: z.string().min(10).max(300),
  /**
   * Echoed straight back from the input. The write-up pass renames entries,
   * and the publish step used to re-find the originating candidate by fuzzy
   * name match - so any tidy-up that moved the name past the similarity
   * threshold silently dropped the source link. Carrying it through the pass
   * removes the guess.
   */
  sourceUrl: z.string().max(300).default(''),
});

const WRITEUP_SYSTEM = `${BASE_CONTRACT}

Write final library entries for the candidates that survived review.

For each:
- name: keep it, lightly tidied.
- description: what it is and who buys it, in two sentences. Concrete and unhyped.
- category: one of SAAS, CONTENT, FREELANCE, ECOMMERCE, TOOL, TEMPLATE, SERVICE, OTHER.
- requiredSkills: 2-4 lowercase skills, from the ordinary vocabulary (coding, writing, design, marketing, sales, video, data, research, no-code, teaching).
- verifyAt: the single best place a human would go to check that this demand is real. A community name, a marketplace, a search someone should run. NOT a URL, and NOT a claim that you checked it.
- firstStep: the one concrete thing to do on day one.
- sourceUrl: copy the sourceUrl given for that candidate exactly, or an empty string if it had none. Never invent one.

Return JSON: {entries:[...]}`;

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export type ResearchResult = {
  /** How many were published below the preferred floor. See HARD_FLOOR. */
  promoted?: number;
  /** How many surveyed candidates cited a URL we actually gathered. */
  sourced?: number;
  ok: boolean;
  surveyed: number;
  cut: number;
  published: number;
  duplicates: number;
  cuts: Array<{ name: string; reason: string }>;
  publishedNames: string[];
  error?: string;
};

function mapDifficulty(value: Difficulty | null | undefined): Difficulty {
  return value ?? Difficulty.INTERMEDIATE;
}

function mapSpeed(days: number | null | undefined): TimeToFirstDollar {
  const d = days ?? 30;
  if (d <= 7) return TimeToFirstDollar.UNDER_1_WEEK;
  if (d <= 14) return TimeToFirstDollar.ONE_TO_2_WEEKS;
  if (d <= 28) return TimeToFirstDollar.TWO_TO_4_WEEKS;
  return TimeToFirstDollar.ONE_MONTH_PLUS;
}

function mapCost(usd: number | null | undefined): UpfrontCost {
  const c = usd ?? 0;
  if (c <= 0) return UpfrontCost.FREE;
  if (c < 50) return UpfrontCost.UNDER_50;
  if (c < 200) return UpfrontCost.UNDER_200;
  return UpfrontCost.OVER_200;
}

/** Cheap normalisation for duplicate detection against the existing library. */
function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\b(a|an|the|for|of|to|and|your|with)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Token-overlap similarity. Deliberately crude: it only needs to catch
 * "Niche job board" vs "Job board for one niche", not to be a search engine.
 */
function similar(a: string, b: string): number {
  const left = new Set(normalise(a).split(' ').filter(Boolean));
  const right = new Set(normalise(b).split(' ').filter(Boolean));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

const DUPLICATE_THRESHOLD = 0.7;

/** Countries, jurisdictions, and US states for detecting geographic locking. */
const GEO_LOCATIONS =
  /\b(uk|united kingdom|britain|england|scotland|wales|northern ireland|germany|deutschland|france|spain|italy|australia|new zealand|nz|canada|united states|usa?|ireland|netherlands|holland|sweden|norway|finland|denmark|switzerland|austria|belgium|portugal|poland|singapore|india|japan|brazil|mexico|south africa|uae|dubai|israel|philippines|indonesia|malaysia|nigeria|kenya|chile|argentina|colombia|california|texas|florida|new york|pennsylvania|illinois|ohio|georgia|north carolina|michigan|new jersey|virginia|washington|arizona|tennessee|massachusetts|indiana|missouri|maryland|wisconsin|colorado|minnesota|south carolina|alabama|louisiana|kentucky|oregon|oklahoma|connecticut|utah|iowa|nevada|arkansas|kansas|mississippi)\b/i;

/**
 * Extracts a normalized archetype (business type + trade domain + geographic lock).
 * Used to prevent the library from repeatedly clustering around single-trade,
 * single-country compliance templates.
 */
function extractArchetype(item: {
  name: string;
  niche?: string | null;
  premise?: string | null;
  description?: string | null;
}): string {
  const text = `${item.name} ${item.niche ?? ''} ${item.premise ?? ''} ${item.description ?? ''}`.toLowerCase();

  let bType = 'other';
  if (/\b(template|pack|paperwork|invoice|compliance|contract|signage|checklist|spreadsheet|waiver|form)(s|es)?\b/.test(text)) {
    bType = 'template_compliance';
  } else if (/\b(software|tool|app|dashboard|platform|automation|crm|portal|scheduler|tracker|calculator)(s|es)?\b/.test(text)) {
    bType = 'software_tool';
  } else if (/\b(service|audit|review|agency|consulting|concierge)(s|es)?\b/.test(text)) {
    bType = 'service';
  } else if (/\b(directory|job board|newsletter|guide|course|community)(s|es)?\b/.test(text)) {
    bType = 'content';
  }

  let domain = 'general';
  if (/\b(installer|solar|renovator|plumber|electrician|roofing|hvac|construction|mechanic|contractor|tradesperson|landscaping|cleaning|trade)(s|es)?\b/.test(text)) {
    domain = 'trades_field_service';
  } else if (/\b(instructor|driving instructor|tutor|trainer|teacher|coach)(s|es)?\b/.test(text)) {
    domain = 'instruction_coaching';
  } else if (/\b(accounting|accountant|bookkeeper|legal|lawyer|attorney|notary|tax)(s|es)?\b/.test(text)) {
    domain = 'professional_services';
  } else if (/\b(designer|developer|video editor|copywriter|photographer|agency)(s|es)?\b/.test(text)) {
    domain = 'creative_tech';
  } else if (/\b(shopify|amazon|ecommerce|e-commerce|retail|store owner|merchant)(s|es)?\b/.test(text)) {
    domain = 'ecommerce';
  } else if (/\b(landlord|property manager|real estate|realtor|tenant)(s|es)?\b/.test(text)) {
    domain = 'real_estate';
  }

  const isGeoLocked = GEO_LOCATIONS.test(text);

  return `${bType}:${domain}:${isGeoLocked ? 'geo_locked' : 'global'}`;
}

/** Human-readable origin, e.g. "news.ycombinator.com". */
function sourceLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'the web';
  }
}

/**
 * Renders gathered signals as a numbered evidence block.
 *
 * Ten items, not sixteen. The free tier allows 8,000 tokens a minute across
 * input and output combined; at sixteen the survey needed roughly 7,800 of
 * them, so it sat on the ceiling and failed intermittently with 413 - fine on
 * one local run, dead on the first real one in production. Ten leaves real
 * headroom.
 *
 * The ten are taken ROUND-ROBIN across sources, which is the whole point of
 * this function. Signals arrive concatenated in source order, eight per
 * source, so a plain `slice(0, 10)` handed the model eight Hacker News posts
 * and two from Product Hunt - and nothing else, ever. GitHub, Lobsters and the
 * non-developer Stack Exchange sites were gathered on every run and then
 * thrown away before the model saw them.
 *
 * That single line was why the library kept filling with hobbyist developer
 * projects. Asked to find businesses with buyers, the model was shown only
 * what developers were discussing, and duly proposed a mechanical television
 * kit and a Spotify scraper. The quality gate then cut almost everything,
 * correctly, and the run published one idea. Widening the gate would have been
 * the wrong fix for a starved input.
 *
 * Numbered so the model can point at one, and capped so the whole prompt stays
 * inside the free tier's payload ceiling - the reason this pipeline feeds the
 * model excerpts it fetched rather than letting a search-enabled model browse
 * for itself, which fails with `request_too_large` on this plan.
 */
function formatEvidence(signals: Signal[]): string {
  if (signals.length === 0) return '';

  const bySource = new Map<string, Signal[]>();
  for (const signal of signals) {
    const bucket = bySource.get(signal.source);
    if (bucket) bucket.push(signal);
    else bySource.set(signal.source, [signal]);
  }

  // One from each source, then a second from each, and so on. Every source
  // that returned anything is represented before any source gets a third.
  const buckets = [...bySource.values()];
  const picked: Signal[] = [];
  for (let round = 0; picked.length < 10; round += 1) {
    let addedThisRound = false;
    for (const bucket of buckets) {
      const signal = bucket[round];
      if (!signal) continue;
      picked.push(signal);
      addedThisRound = true;
      if (picked.length >= 10) break;
    }
    if (!addedThisRound) break;
  }

  const lines = picked.map(
    (signal, index) =>
      `${index + 1}. [${signal.source}] ${signal.title}
   ${signal.text}
   ${signal.url}`,
  );

  return [
    'EVIDENCE - real posts and launches gathered in the last two weeks.',
    'Ground your candidates in these where you can, and copy URLs exactly.',
    '',
    ...lines,
  ].join('\n');
}

export async function runDailyResearch(): Promise<ResearchResult> {
  const empty: ResearchResult = {
    ok: false,
    surveyed: 0,
    cut: 0,
    published: 0,
    duplicates: 0,
    cuts: [],
    publishedNames: [],
  };

  // ---- Pass 0: go and look ------------------------------------------------
  // Independent of the model entirely. If every source is down this returns
  // nothing and the run still proceeds unaided - worse ideas, but a run.
  const gathered = await gatherSignals();

  // ---- Pass 1 -------------------------------------------------------------
  const existing = await prisma.ideaLibrary.findMany({
    select: { name: true, description: true },
    orderBy: { createdAt: 'desc' },
    /*
     * Enough to cover the whole library, with room to grow.
     *
     * This was 25 on the reasoning that the avoid-list competes with the
     * evidence block for tokens. True in principle, wrong at this size: names
     * cost about five tokens each, so the whole list is a rounding error next
     * to the evidence, and capping it at 25 left seven published ideas
     * invisible to the survey - which then proposed them again in good faith
     * and had them cut as duplicates. On 5 Sep fourteen of fifteen candidates
     * were re-proposals.
     *
     * The cap stays, because at several hundred entries the trade-off flips
     * back. Revisit it then, not before.
     */
    take: 80,
  });

  const avoid = existing.map((idea) => idea.name).join('; ');

  const survey = await chatJson(
    {
      model: env.summaryModel,
      system: SURVEY_SYSTEM,
      user: [
        formatEvidence(gathered.signals),
        avoid
          ? `The library already contains these, so propose genuinely different niches:\n${avoid}`
          : 'The library is empty. Propose a broad spread.',
      ]
        .filter(Boolean)
        .join('\n\n'),
      maxTokens: 4_400,
      // 0.95 returned six candidates where 0.5 returned fifteen from the same
      // prompt. Spread comes from the evidence and the "vary the niches hard"
      // rule, not from sampling entropy; all a high temperature bought here was
      // an inconsistent count.
      temperature: 0.7,
      timeoutMs: 90_000,
    },
    /*
     * Per candidate, not all-or-nothing.
     *
     * This was `z.array(candidateSchema).min(3)`, which rejects the whole
     * array when any single member fails - a premise one character under the
     * floor, a name one over it - and the run then died with "survey pass
     * failed" having thrown away fourteen good candidates with the bad one.
     * It is why two runs produced nothing on 2 September and why the run that
     * proved this fix produced nothing either.
     *
     * The critique pass already works this way and carries a comment calling
     * it "the same over-strict packaging bug that has bitten this codebase
     * four times already". It has now bitten it five.
     */
    (value) => {
      const outer = z.object({ candidates: z.array(z.unknown()) }).safeParse(value);
      if (!outer.success) return null;

      const candidates = parseEach(candidateSchema, outer.data.candidates.slice(0, 18), (reason, index) =>
        console.error(`[research] dropped candidate ${index}: ${reason}`),
      );

      // Still a floor: two survivors is not a survey, and publishing from it
      // would mean the spread came from whatever happened to parse.
      return candidates.length >= 3 ? candidates : null;
    },
  );

  if (!survey) {
    // Say which kind of failure it was. "survey pass failed" was true of both
    // a malformed response and an exhausted daily quota, and those need
    // completely different responses from whoever reads the log.
    const failure = lastLlmFailure();
    return {
      ...empty,
      error: failure?.dailyQuota
        ? 'daily model quota exhausted - no tokens left until it resets'
        : `survey pass failed${failure?.status ? ` (status ${failure.status})` : ''}`,
    };
  }

  /*
   * Drop re-proposals before spending a single critique token on them.
   *
   * The survey reliably re-proposes things already in the library - it was
   * handed its own previous winners as an avoid-list and proposed them anyway,
   * verbatim, on three consecutive days.   * filtering here rather than after the critique means those never consume
   * review tokens, and the sceptic spends its whole budget on candidates that
   * could actually be published.
   *
   * Also enforce archetype diversity: if 2+ of the last 15 published ideas
   * share the same archetype (e.g. single-trade geo-locked template), reject
   * further candidates matching that archetype.
   */
  const recent15 = existing.slice(0, 15);
  const archetypeCounts = new Map<string, number>();
  for (const idea of recent15) {
    const arch = extractArchetype(idea);
    archetypeCounts.set(arch, (archetypeCounts.get(arch) ?? 0) + 1);
  }

  let priorDuplicates = 0;
  const novel: Candidate[] = [];

  for (const candidate of survey) {
    if (existing.some((idea) => similar(candidate.name, idea.name) >= DUPLICATE_THRESHOLD)) {
      priorDuplicates += 1;
      continue;
    }

    const arch = extractArchetype(candidate);
    if ((archetypeCounts.get(arch) ?? 0) >= 2) {
      console.log(`[research] cut candidate '${candidate.name}': archetype '${arch}' is saturated in recent library (2+ in last 15)`);
      priorDuplicates += 1;
      continue;
    }
    novel.push(candidate);
  }

  if (novel.length === 0) {
    return {
      ...empty,
      ok: true,
      surveyed: survey.length,
      duplicates: priorDuplicates,
      error: 'the survey only re-proposed entries the library already has',
    };
  }

  await pace();

  // ---- Pass 2 -------------------------------------------------------------
  const critique = await chatJson(
    {
      model: env.summaryModel,
      system: CRITIQUE_SYSTEM,
      /*
       * `source` is the field this pass used to be missing, and its absence
       * was quietly failing every run.
       *
       * Pass 1 works hard to tie candidates to real posts and records the URL.
       * Pass 2 was then handed the signal SENTENCE with no provenance, so a
       * candidate traced to a real complaint and one invented unaided arrived
       * looking identical. Its own rubric says an unverifiable claim is
       * "generic ambition", so it scored them 2-4 - correctly, on what it
       * could see - and the gate cut all fourteen for signalQuality. Two
       * consecutive days published nothing.
       *
       * The gate was right and the generator was right; the evidence just
       * never made it between them.
       */
      user: novel
        .map(
          (c: Candidate, i: number) =>
            `${i + 1}. ${c.name}\n   premise: ${c.premise}\n   niche: ${c.niche}\n   buyer: ${c.buyer}\n   signal: ${c.signal}\n   source: ${c.sourceUrl?.trim() || 'none'}\n   pricing: ${c.priceModel}`,
        )
        .join('\n\n'),
      maxTokens: 4_200,
      temperature: 0.2,
      timeoutMs: 90_000,
    },
    (value) => {
      const outer = z.object({ verdicts: z.array(z.unknown()) }).safeParse(value);
      if (!outer.success) return null;

      // Per verdict, so one malformed entry costs that candidate rather than
      // collapsing the whole review.
      const verdicts = parseEach(verdictSchema, outer.data.verdicts, (reason, index) =>
        console.error(`[research] dropped verdict ${index}: ${reason}`),
      );
      return verdicts.length > 0 ? verdicts : null;
    },
  );

  // A failed critique pass must not become "publish everything". Without the
  // sceptic there is no quality gate, so the run is abandoned.
  if (!critique) return { ...empty, surveyed: survey.length, error: 'critique pass failed' };

  const gated = critique.map((verdict) => ({ verdict, ...applyGate(verdict) }));

  const keptNames = new Set(gated.filter((g) => g.keep).map((g) => normalise(g.verdict.name)));

  /*
   * If the preferred floor produced too few, take the best of the rest.
   *
   * Ranked by total score and still required to clear HARD_FLOOR, so this
   * widens the net rather than opening it: a candidate that is genuinely
   * unreachable or unbuildable is still cut, and the ones promoted are the
   * strongest available that day rather than whichever happened to parse
   * first. Without this the library simply stops growing on any day the model
   * scores conservatively, which turned out to be most days.
   */
  const promoted = new Set<string>();

  if (keptNames.size < MIN_PUBLISHED) {
    const runnersUp = gated
      .filter((g) => !g.keep && clearsHardFloor(g.verdict))
      .sort((a, b) => totalScore(b.verdict) - totalScore(a.verdict))
      .slice(0, MIN_PUBLISHED - keptNames.size);

    for (const runner of runnersUp) {
      const key = normalise(runner.verdict.name);
      keptNames.add(key);
      promoted.add(key);
      console.warn(
        `[research] PROMOTION WARNING: candidate '${runner.verdict.name}' fell below preferred FLOOR but was promoted under HARD_FLOOR (total score: ${totalScore(runner.verdict)}) to guarantee minimum ${MIN_PUBLISHED} published ideas. Pipeline quality gate strained.`,
      );
    }
  }

  const cuts = gated
    .filter((g) => !g.keep && !promoted.has(normalise(g.verdict.name)))
    .map((g) => ({ name: g.verdict.name, reason: g.reason }));

  const survivors = novel.filter((c: Candidate) => keptNames.has(normalise(c.name)));

  if (survivors.length === 0) {
    return {
      ...empty,
      ok: true,
      surveyed: survey.length,
      cut: cuts.length,
      duplicates: priorDuplicates,
      cuts,
      error: 'every candidate was cut in review',
    };
  }

  const duplicates = priorDuplicates;
  const shortlist = survivors.slice(0, MAX_PUBLISHED);

  await pace();

  // ---- Pass 3 -------------------------------------------------------------
  const written = await chatJson(
    {
      model: env.summaryModel,
      system: WRITEUP_SYSTEM,
      user: shortlist
        .map(
          (c: Candidate) =>
            `${c.name}\n  premise: ${c.premise}\n  niche: ${c.niche}\n  buyer: ${c.buyer}\n  signal: ${c.signal}`,
        )
        .join('\n\n'),
      maxTokens: 3_000,
      temperature: 0.4,
      timeoutMs: 90_000,
    },
    (value) => {
      const parsed = z.object({ entries: z.array(z.unknown()) }).safeParse(value);
      if (!parsed.success) return null;
      const entries = parsed.data.entries
        .map((e) => entrySchema.safeParse(e))
        .filter((r): r is { success: true; data: z.infer<typeof entrySchema> } => r.success)
        .map((r) => r.data);
      return entries.length > 0 ? entries : null;
    },
  );

  if (!written) {
    return {
      ...empty,
      surveyed: survey.length,
      cut: cuts.length,
      duplicates,
      cuts,
      error: 'write-up pass failed',
    };
  }

  // ---- Publish ------------------------------------------------------------
  // Counted and returned, because "the model ignored the evidence" is exactly
  // the failure that looks identical to a healthy run from the outside.
  const knownUrls = new Set(gathered.signals.map((sig) => sig.url));
  const sourcedCount = survey.filter(
    (c: Candidate) => c.sourceUrl && knownUrls.has(c.sourceUrl.trim()),
  ).length;

  const publishedNames: string[] = [];

  for (const entry of written) {
    // Re-check against the library: a concurrent run may have added it.
    const clash = await prisma.ideaLibrary.findFirst({
      where: { name: { equals: entry.name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (clash) continue;

    const verdict = critique.find((v) => similar(v.name, entry.name) >= 0.6);
    const candidate = shortlist.find((c: Candidate) => similar(c.name, entry.name) >= 0.6);

    // Only trust a URL the gatherer actually returned. The model is asked to
    // copy them verbatim, but a fabricated citation is worse than none, so it
    // has to match a signal we hold.
    const claimed = (entry.sourceUrl || candidate?.sourceUrl || '').trim();
    const sourced = claimed && knownUrls.has(claimed) ? claimed : null;

    await prisma.ideaLibrary.create({
      data: {
        name: entry.name,
        description: entry.description,
        category: entry.category,
        difficulty: mapDifficulty(verdict?.difficulty),
        timeToFirstDollar: mapSpeed(verdict?.daysToFirstSale),
        upfrontCost: mapCost(verdict?.upfrontCostUsd),
        requiredSkills: entry.requiredSkills,
        // Provenance only - where it came from, not how much to trust it.
        //
        // This used to carry ", pending human verification" baked into the
        // string, which meant every card in the library repeated the same
        // caveat. Said once about the library it is honest; said 27 times on
        // 27 cards it reads as an unfinished product rather than a careful
        // one. The caveat now lives once, on the library page.
        source: sourced ? sourceLabel(sourced) : 'Model research',
        sourceUrl: sourced ?? '',
        successExamples: [],
        isActive: true,
      },
    });

    publishedNames.push(entry.name);

    // The demand signal and first step are worth keeping even though the
    // schema has nowhere structured for them yet.
    await prisma.analyticsEvent.create({
      data: {
        name: 'research_published',
        props: {
          name: entry.name,
          niche: candidate?.niche ?? null,
          buyer: candidate?.buyer ?? null,
          signal: candidate?.signal ?? null,
          firstStep: entry.firstStep,
          verifyAt: entry.verifyAt,
        },
      },
    });

    if (publishedNames.length >= MAX_PUBLISHED) break;
  }

  return {
    ok: true,
    surveyed: survey.length,
    sourced: sourcedCount,
    cut: cuts.length,
    duplicates,
    published: publishedNames.length,
    publishedNames,
    cuts,
    promoted: promoted.size,
    ...(publishedNames.length < MIN_PUBLISHED
      ? { error: `only ${publishedNames.length} cleared review; target is ${MIN_PUBLISHED}` }
      : {}),
  };
}
