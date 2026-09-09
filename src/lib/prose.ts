/**
 * Turning model prose into something readable.
 *
 * Task descriptions are written by a model and land in two places: a web page
 * and an email. Two things went wrong with rendering them raw.
 *
 * The model emits markdown emphasis even when told not to, so "**New → Google
 * Sheets**" appeared on screen with the asterisks in it. And it numbers steps
 * inline, so nine instructions arrived as one dense paragraph reading
 * "1. Open Google Drive ... 2. Rename the sheet ... 3. In row 1, create
 * headers" - which is the single most important text in the product, rendered
 * as a wall.
 *
 * The prompt now forbids markdown, which fixes new plans. This fixes the ones
 * already written, and covers the model ignoring the instruction, which it
 * will.
 */

export type ProseBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'steps'; items: string[] };

/**
 * Replaces the dashes that make prose read as machine-written.
 *
 * An em-dash is the single most recognisable tell of generated text, and the
 * model produces them constantly whatever the prompt says - along with
 * en-dashes and non-breaking hyphens, which it slips into ordinary compound
 * words ("Shot‑List", "MISRA‑C"). The prompts now forbid them, and this
 * catches the ones that arrive anyway, including everything already written
 * and sitting in the database.
 *
 * An em-dash between spaces becomes a comma, because that is what it was
 * standing in for. Tight against words it is usually a range or a compound,
 * so it becomes "to" between digits and a plain hyphen otherwise.
 */
export function plainDashes(value: string): string {
  return value
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2')
    .replace(/\s+[–—]\s+/g, ', ')
    .replace(/[–—]/g, '-')
    .replace(/‑/g, '-')
    .replace(/,\s*,/g, ',')
    .replace(/\s+,/g, ',');
}

/**
 * The same, applied to every string inside a parsed model response.
 *
 * Applied once at the JSON boundary in lib/openai.ts rather than at each of
 * the several dozen places model text is rendered. Object keys are left alone;
 * only values are touched, and only the three dash characters, so URLs and
 * identifiers pass through unchanged.
 */
export function plainDashesDeep<T>(value: T): T {
  if (typeof value === 'string') return plainDashes(value) as unknown as T;
  if (Array.isArray(value)) return value.map(plainDashesDeep) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) out[key] = plainDashesDeep(inner);
    return out as T;
  }
  return value;
}

/** Strips markdown emphasis and code ticks, leaving the words. */
export function stripMarkdown(value: string): string {
  return plainDashes(value)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|[\s(])\*(\S(?:.*?\S)?)\*(?=[\s.,;:!?)]|$)/g, '$1$2')
    .replace(/(^|[\s(])_(\S(?:.*?\S)?)_(?=[\s.,;:!?)]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

/**
 * Splits a description into paragraphs and step lists.
 *
 * A run of "1. ", "2. " markers becomes a list whether the model separated
 * them with newlines or ran them together in one line. Numbering has to start
 * at 1 and stay consecutive to count - otherwise "you have 2. 5 hours" and
 * every price and version number in the text would split the paragraph.
 */
export function toBlocks(raw: string): ProseBlock[] {
  const text = stripMarkdown(raw);
  if (!text) return [];

  const blocks: ProseBlock[] = [];

  for (const chunk of text.split(/\n{2,}/)) {
    const piece = chunk.trim();
    if (!piece) continue;

    const parsed = splitSteps(piece);
    if (parsed) {
      if (parsed.preamble) {
        blocks.push({ kind: 'paragraph', text: parsed.preamble.replace(/\s*\n\s*/g, ' ') });
      }
      blocks.push({ kind: 'steps', items: parsed.items });
    } else {
      blocks.push({ kind: 'paragraph', text: piece.replace(/\s*\n\s*/g, ' ') });
    }
  }

  return blocks;
}

function splitSteps(piece: string): { preamble?: string; items: string[] } | null {
  // Every "N." or "N)" that could start a step, in order of appearance.
  const marks: Array<{ index: number; number: number; length: number }> = [];
  const pattern = /(?:^|[\s\n])(\d{1,2})[.)]\s+/g;

  for (let match = pattern.exec(piece); match; match = pattern.exec(piece)) {
    const leading = match[0].length - match[0].trimStart().length;
    marks.push({
      index: match.index + leading,
      number: Number(match[1]),
      length: match[0].length - leading,
    });
  }

  // Keep only the consecutive run starting at 1. Anything else is prose that
  // happens to contain a number followed by a full stop.
  const run: typeof marks = [];
  for (const mark of marks) {
    if (mark.number === run.length + 1) run.push(mark);
  }
  if (run.length < 2) return null;

  const preamble = piece.slice(0, run[0]!.index).trim();
  const items: string[] = [];
  for (let i = 0; i < run.length; i += 1) {
    const from = run[i]!.index + run[i]!.length;
    const to = i + 1 < run.length ? run[i + 1]!.index : piece.length;
    const item = piece.slice(from, to).trim().replace(/\s*\n\s*/g, ' ');
    if (item) items.push(item);
  }

  if (items.length < 2) return null;
  return { preamble: preamble || undefined, items };
}
