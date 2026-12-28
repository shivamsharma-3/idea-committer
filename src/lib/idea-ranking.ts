import type { Budget, UpfrontCost } from '@prisma/client';

export const costs: Record<Budget, UpfrontCost[]> = {
  ZERO: ['FREE'],
  UNDER_50: ['FREE', 'UNDER_50'],
  UNDER_200: ['FREE', 'UNDER_50', 'UNDER_200'],
  OVER_200: ['FREE', 'UNDER_50', 'UNDER_200', 'OVER_200'],
};

type Profile = {
  workMode?: string;
  skills: string[];
  enjoys: string;
  problemFocus?: string;
  refinement?: string;
  dailyHours: number;
  budget: Budget;
  avoid: string[];
};

type Idea = {
  workMode?: string;
  name: string;
  description: string;
  category: string;
  difficulty: string;
  upfrontCost: UpfrontCost;
  requiredSkills: string[];
  whyThisFits?: string;
};

const aliases: Record<string, string> = {
  programming: 'coding',
  developer: 'coding',
  javascript: 'coding',
  python: 'coding',
  copywriting: 'writing',
  writer: 'writing',
  blogging: 'writing',
  tutoring: 'teaching',
  tutor: 'teaching',
  teacher: 'teaching',
  designer: 'design',
  figma: 'design',
  analytics: 'data',
  excel: 'spreadsheet',
  sheet: 'spreadsheet',
  sale: 'sales',
  code: 'coding',
  nocode: 'no-code',
};
const filler = new Set(
  'the and that this for with from who how are want like enjoy help people build make have more some something ideas using about'.split(
    ' ',
  ),
);

function tokens(value: string) {
  return [
    ...new Set(
      value
        .toLowerCase()
        .replace(/\bno[\s‑–-]?code\b/g, 'nocode')
        .match(/[\p{L}\p{N}]+/gu)
        ?.filter((word) => word.length > 1 && !filler.has(word))
        .map((word) => {
          if (Object.hasOwn(aliases, word)) return aliases[word]!;
          const key = word.length > 4 && !word.endsWith('ss') ? word.replace(/s$/, '') : word;
          return Object.hasOwn(aliases, key) ? aliases[key]! : key;
        }),
    ),
  ];
}

export function sameIdea(a: string, b: string) {
  const left = tokens(a),
    right = tokens(b);
  const shared = left.filter((t) => right.includes(t)).length;
  return (
    a.trim().toLowerCase() === b.trim().toLowerCase() ||
    (shared > 0 && shared / (left.length + right.length - shared) >= 0.75)
  );
}

// Re-rank both sources with the same constraints. Scores are comparative, never probabilities.
export function rankIdeas<T extends Idea>(rows: T[], profile: Profile, limit = 3) {
  const skills = new Set(profile.skills.flatMap(tokens));
  const exclude = new Set<string>();
  const positive = (profile.refinement ?? '').replace(
    /\b(?:avoid|without|no|less|not)\s+(?:any\s+)?([\w-]+)/gi,
    (_, term: string) => {
      tokens(term).forEach((t) => exclude.add(t));
      return '';
    },
  );
  const focus = tokens(profile.problemFocus ?? ''),
    interests = tokens(profile.enjoys),
    request = tokens(positive);
  const ranked = rows.flatMap((row) => {
    if (
      (profile.workMode && row.workMode !== profile.workMode) ||
      !costs[profile.budget].includes(row.upfrontCost) ||
      profile.avoid.some((name) => sameIdea(row.name, name))
    )
      return [];
    const required = tokens(row.requiredSkills.join(' '));
    const text = new Set(
      tokens([row.name, row.description, row.category, ...row.requiredSkills].join(' ')),
    );
    if (
      [...exclude].some((t) => text.has(t)) ||
      (required.includes('coding') && !skills.has('coding'))
    )
      return [];
    const matched = required.filter((t) => skills.has(t));
    const gaps = required.filter((t) => !skills.has(t));
    const hits = (terms: string[]) => terms.filter((t) => text.has(t)).slice(0, 3);
    const problem = hits(focus),
      enjoys = hits(interests),
      refined = hits(request);
    if (!matched.length && !problem.length && !enjoys.length && !refined.length) return [];
    const time =
      profile.dailyHours <= 2
        ? ({ BEGINNER: 3, INTERMEDIATE: 0, ADVANCED: -5 }[row.difficulty] ?? 0)
        : 0;
    const score =
      (6 * matched.length) / Math.max(1, required.length) -
      gaps.length +
      4 * problem.length +
      2 * enjoys.length +
      5 * refined.length +
      time +
      Number(row.upfrontCost === 'FREE');
    const topic = [...refined, ...problem, ...enjoys]
      .filter((t) => !matched.includes(t))
      .slice(0, 2)
      .join(' and ');
    const reason = [
      matched.length ? 'Uses ' + matched.slice(0, 2).join(' and ') + '.' : '',
      topic ? 'Related to ' + topic + '.' : '',
      gaps.length ? 'Also needs ' + gaps.join(', ') + '.' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return [{ row, score, reason }];
  });
  const picks: T[] = [];
  while (ranked.length && picks.length < limit) {
    // Prefer variety only among close matches.
    const value = (item: (typeof ranked)[number]) =>
      item.score - 2 * Number(picks.some((p) => p.category === item.row.category));
    ranked.sort((a, b) => value(b) - value(a) || a.row.name.localeCompare(b.row.name));
    const { row, reason } = ranked.shift()!;
    if (picks.some((p) => sameIdea(p.name, row.name))) continue;
    picks.push({ ...row, whyThisFits: row.whyThisFits || reason || 'Within your stated budget.' });
  }
  return picks;
}
