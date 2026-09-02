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

/** Strips markdown emphasis and code ticks, leaving the words. */
export function stripMarkdown(value: string): string {
  return value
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

    const items = splitSteps(piece);
    if (items) blocks.push({ kind: 'steps', items });
    else blocks.push({ kind: 'paragraph', text: piece.replace(/\s*\n\s*/g, ' ') });
  }

  return blocks;
}

function splitSteps(piece: string): string[] | null {
  // Every "N." that could start a step, in order of appearance.
  const marks: Array<{ index: number; number: number; length: number }> = [];
  const pattern = /(?:^|[\s\n])(\d{1,2})\.\s+/g;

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

  const items: string[] = [];
  for (let i = 0; i < run.length; i += 1) {
    const from = run[i]!.index + run[i]!.length;
    const to = i + 1 < run.length ? run[i + 1]!.index : piece.length;
    const item = piece.slice(from, to).trim().replace(/\s*\n\s*/g, ' ');
    if (item) items.push(item);
  }

  // A preamble before step 1 would be lost, so only treat the whole chunk as a
  // list when there isn't one.
  if (piece.slice(0, run[0]!.index).trim().length > 0) return null;

  return items.length >= 2 ? items : null;
}
