import { ProspectStage } from '@prisma/client';
import type { Funnel } from './funnel';

/**
 * Turning rows of named people back into the seven funnel numbers.
 *
 * A funnel is cumulative, which is the only subtle thing here. Somebody who is
 * paying was also found, contacted, replied and tried it, so one PAYING row
 * increments all seven counts. Counting each row only at its current stage
 * produces a funnel that looks like a bar chart of where people are stuck,
 * which is a different and much less useful picture - every successful
 * customer would vanish from the top of it.
 */

/** Stage order, and the funnel key each one fills. Index is the rank. */
const LADDER: Array<{ stage: ProspectStage; key: keyof Funnel }> = [
  { stage: ProspectStage.FOUND, key: 'found' },
  { stage: ProspectStage.CONTACTED, key: 'contacted' },
  { stage: ProspectStage.REPLIED, key: 'replied' },
  { stage: ProspectStage.CONVERSATION, key: 'conversations' },
  { stage: ProspectStage.TRIAL, key: 'trials' },
  { stage: ProspectStage.ACTIVE, key: 'active' },
  { stage: ProspectStage.PAYING, key: 'paying' },
];

export type ProspectRow = {
  stage: ProspectStage;
  contactedAt: Date | null;
  repliedAt: Date | null;
};

const EMPTY: Funnel = {
  found: 0,
  contacted: 0,
  replied: 0,
  conversations: 0,
  trials: 0,
  active: 0,
  paying: 0,
};

export function funnelFromProspects(rows: ProspectRow[]): Funnel {
  const funnel: Funnel = { ...EMPTY };

  for (const row of rows) {
    /*
     * A dead prospect still counts for everything they actually reached.
     *
     * Dropping them would make the funnel improve every time somebody says no,
     * which is precisely backwards: a channel that produces fifty rejections
     * has a contact rate of fifty, and hiding that turns the one honest signal
     * into a flattering one. The timestamps are stored for exactly this - the
     * stage is gone once they die, the history is not.
     */
    if (row.stage === ProspectStage.DEAD) {
      funnel.found += 1;
      if (row.contactedAt) funnel.contacted += 1;
      if (row.repliedAt) funnel.replied += 1;
      continue;
    }

    const rank = LADDER.findIndex((step) => step.stage === row.stage);
    if (rank < 0) continue;
    for (let i = 0; i <= rank; i += 1) funnel[LADDER[i]!.key] += 1;
  }

  return funnel;
}

/**
 * Which numbers to believe.
 *
 * Rows win when they exist, because they are evidence and the typed counts are
 * a memory. But typed counts are not deprecated: somebody who has emailed two
 * hundred people is not going to enter two hundred rows to find out their reply
 * rate, and demanding it is how the funnel goes unused. Whichever describes
 * more people is the one that gets read.
 */
export function resolveFunnel(
  typed: Funnel,
  rows: ProspectRow[],
): {
  funnel: Funnel;
  source: 'prospects' | 'typed';
} {
  if (rows.length === 0) return { funnel: typed, source: 'typed' };

  const derived = funnelFromProspects(rows);
  return derived.found >= typed.found
    ? { funnel: derived, source: 'prospects' }
    : { funnel: typed, source: 'typed' };
}

/** The stage a prospect moves to next, or null at the end of the ladder. */
export function nextStage(stage: ProspectStage): ProspectStage | null {
  const rank = LADDER.findIndex((step) => step.stage === stage);
  if (rank < 0 || rank >= LADDER.length - 1) return null;
  return LADDER[rank + 1]!.stage;
}

export const STAGE_LABEL: Record<ProspectStage, string> = {
  FOUND: 'Found',
  CONTACTED: 'Contacted',
  REPLIED: 'Replied',
  CONVERSATION: 'Conversation',
  TRIAL: 'Demo booked',
  ACTIVE: 'Tried it',
  PAYING: 'Paying',
  DEAD: 'Not happening',
};

export const STAGE_ORDER: ProspectStage[] = [
  ...LADDER.map((step) => step.stage),
  ProspectStage.DEAD,
];

/** A cue to review the thread, never permission to send. */
export function awaitingReply(
  row: { stage: ProspectStage; contactedAt: string | Date | null; repliedAt: string | Date | null },
  now: number,
) {
  return (
    row.stage === 'CONTACTED' &&
    !row.repliedAt &&
    !!row.contactedAt &&
    now - new Date(row.contactedAt).getTime() >= 3 * 86400000
  );
}
