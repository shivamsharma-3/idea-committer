export const DIMENSIONS = ['clarity', 'fit', 'market', 'speed', 'risk'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Scores = Record<Dimension, number>;

export const DIMENSION_LABELS: Record<Dimension, string> = {
  clarity: 'Clarity',
  fit: 'User-idea fit',
  market: 'Market demand',
  speed: 'Speed to value',
  risk: 'Completion risk',
};

export const DIMENSION_HELP: Record<Dimension, string> = {
  clarity: 'Can this be broken into daily tasks with deliverables someone else could check?',
  fit: 'Is the work a stretch you can just about meet, rather than far above or far below you?',
  market: 'Do people already pay for this kind of thing?',
  speed: 'Can something usable exist inside the sprint window?',
  risk: 'How likely is this to be finished rather than abandoned?',
};

/** Higher is better on every axis, including risk (10 = least likely to quit). */
export const WARN_THRESHOLD = 4;

// ---------------------------------------------------------------------------
// The commitment score
// ---------------------------------------------------------------------------

/**
 * The five dimensions above answer "is this a good idea". These five answer
 * the only question that decides what day one should be: is THIS person going
 * to finish THIS thing, and what is the largest thing nobody knows yet?
 *
 * It is not a second opinion on the first score. It is a re-projection of it
 * onto axes that have a consequence, plus two facts the first score never had
 * access to - how much evidence actually exists, and what they said about
 * themselves in onboarding.
 *
 * Deliberately NOT a third model call. Groq's allowance is 200,000 tokens a
 * day for the whole product and one plan costs about 34,000; spending another
 * call to re-derive numbers already in hand would buy nothing. Two of these
 * axes are already scored, and the other three are facts about provenance and
 * self-report that code knows better than a model does. The model contributes
 * exactly one thing here, in forty tokens on a call already being made: which
 * unknown is biggest, and what would shrink it fastest.
 */
export const COMMITMENT_DIMENSIONS = [
  'demand',
  'feasibility',
  'time',
  'evidence',
  'motivation',
] as const;
export type CommitmentDimension = (typeof COMMITMENT_DIMENSIONS)[number];

export const COMMITMENT_LABELS: Record<CommitmentDimension, string> = {
  demand: 'Demand',
  feasibility: 'Feasibility',
  time: 'Time required',
  evidence: 'Evidence',
  motivation: 'Personal motivation',
};

export const COMMITMENT_HELP: Record<CommitmentDimension, string> = {
  demand: 'Do people already pay for this kind of thing?',
  feasibility: 'Can you build this with the skills and tools you actually have?',
  time: 'Does the work fit the deadline and the hours you said you have?',
  evidence: 'How much of this rests on something real rather than on an assumption?',
  motivation: 'How much of yourself did you say you are putting in?',
};

export type CommitmentResult = {
  scores: Record<CommitmentDimension, number>;
  /** 0-100. Not a grade. The input to what the first deliverables should be. */
  confidence: number;
  /** The weakest axis. This is what the first days get pointed at. */
  weakest: CommitmentDimension;
  biggestUnknown: string;
  firstMove: string;
};

export function band(total: number): 'strong' | 'decent' | 'risky' | 'poor' {
  if (total >= 40) return 'strong';
  if (total >= 30) return 'decent';
  if (total >= 20) return 'risky';
  return 'poor';
}
