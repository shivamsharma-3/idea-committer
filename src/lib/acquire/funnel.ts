/** Directional signals for a cumulative funnel. These counts cannot measure retention. */
export type Funnel = {
  found: number;
  contacted: number;
  replied: number;
  conversations: number;
  trials: number;
  active: number;
  paying: number;
};

export type Stage = {
  key: keyof Funnel;
  label: string;
  value: number;
  /** Conversion from the previous stage. Null for the first, or when empty. */
  rate: number | null;
  /** Roughly what a working funnel does here. Used to flag, never to grade. */
  healthy: number;
};

export type Diagnosis = {
  stages: Stage[];
  /** The stage where the biggest real loss happens, or null if too early. */
  bottleneck: keyof Funnel | null;
  headline: string;
  detail: string;
  /** What to do next, in one instruction. */
  action: string;
  /** True when the problem is the product rather than the outreach. */
  productProblem: boolean;
};

const ORDER: Array<{ key: keyof Funnel; label: string; healthy: number }> = [
  { key: 'found', label: 'Found', healthy: 1 },
  { key: 'contacted', label: 'Contacted', healthy: 0.7 },
  { key: 'replied', label: 'Replied', healthy: 0.2 },
  { key: 'conversations', label: 'Conversation', healthy: 0.5 },
  { key: 'trials', label: 'Demo booked', healthy: 0.3 },
  { key: 'active', label: 'Tried it', healthy: 0.4 },
  { key: 'paying', label: 'Paying', healthy: 0.2 },
];

/** Below this, a ratio is noise rather than a rate. */
export const MIN_SAMPLE = 20;

export function diagnoseFunnel(funnel: Funnel): Diagnosis {
  const stages: Stage[] = ORDER.map((stage, index) => {
    const previous = index === 0 ? null : funnel[ORDER[index - 1]!.key];
    const value = funnel[stage.key];
    return {
      key: stage.key,
      label: stage.label,
      value,
      rate: previous && previous > 0 ? value / previous : null,
      healthy: stage.healthy,
    };
  });

  // ---- Not enough to say anything -----------------------------------------
  if (funnel.contacted < MIN_SAMPLE) {
    const remaining = MIN_SAMPLE - funnel.contacted;
    return {
      stages,
      bottleneck: null,
      headline: 'Too early to diagnose.',
      detail: `You have contacted ${funnel.contacted} ${funnel.contacted === 1 ? 'person' : 'people'}. A few more replies could still change these rates considerably.`,
      action:
        remaining === MIN_SAMPLE
          ? 'Contact 20 people before judging the channel.'
          : `Contact ${remaining} more ${remaining === 1 ? 'person' : 'people'} before judging the channel.`,
      productProblem: false,
    };
  }

  // ---- Acquisition, stage by stage ----------------------------------------
  if (funnel.replied / funnel.contacted < 0.1) {
    return {
      stages,
      bottleneck: 'replied',
      headline: 'Almost nobody is replying.',
      detail: `${funnel.replied} replies from ${funnel.contacted} messages. Check whether your opening line speaks to a problem the recipient has mentioned.`,
      action: 'Try a personal question about a recent post with the next five people you contact.',
      productProblem: false,
    };
  }

  if (funnel.replied >= 5 && funnel.conversations / funnel.replied < 0.35) {
    return {
      stages,
      bottleneck: 'conversations',
      headline: 'People reply, then it goes quiet.',
      detail: `${funnel.replied} replied but only ${funnel.conversations} turned into an ongoing conversation. That gap is usually the second message: a reply gets answered with a pitch, and the person stops.`,
      action:
        'Reply with a single question about their current workflow, not a description of your product.',
      productProblem: false,
    };
  }

  if (funnel.conversations >= 4 && funnel.trials / funnel.conversations < 0.25) {
    return {
      stages,
      bottleneck: 'trials',
      headline: 'Few conversations lead to a demo.',
      detail: `${funnel.conversations} conversations and ${funnel.trials} discovery calls booked. People are willing to discuss their pain, but the invite to a 15-minute diagnostic call is not landing.`,
      action:
        'In the next conversation, propose a concrete 15-minute diagnostic or workflow walkthrough instead of an open-ended invitation.',
      productProblem: false,
    };
  }

  if (funnel.trials >= 3 && funnel.active / funnel.trials < 0.35) {
    return {
      stages,
      bottleneck: 'active',
      headline: 'Few people try it after booking.',
      detail: `${funnel.trials} demos or calls booked, but only ${funnel.active} tested the tool or pilot. The friction is between the call and their first action.`,
      action:
        'Set up the tool together live on the call rather than sending links or instructions afterwards.',
      productProblem: true,
    };
  }

  if (funnel.active >= 3 && funnel.paying === 0) {
    return {
      stages,
      bottleneck: 'paying',
      headline: 'People use it. Nobody pays.',
      detail: `${funnel.active} people tested it and none are paying. Ask what would make it worth paying for.`,
      action:
        'Ask three active trial users directly what it would take for them to commit to paying this month.',
      productProblem: false,
    };
  }

  // ---- Working -------------------------------------------------------------
  return {
    stages,
    bottleneck: null,
    headline: 'Keep tracking these conversations.',
    detail: `${funnel.contacted} contacted, ${funnel.replied} replied, ${funnel.conversations} in conversation, ${funnel.trials} demos booked, ${funnel.active} tried it, ${funnel.paying} paying.`,
    action: 'Test one change with a similar group and compare the results.',
    productProblem: false,
  };
}

export function invalidStage(counts: Funnel) {
  for (const [i, step] of ORDER.entries()) {
    const value = counts[step.key];
    if (!Number.isInteger(value) || value < 0 || value > 10000000)
      return { key: step.key, message: 'Use whole numbers between 0 and 10,000,000.' };
    const previous = ORDER[i - 1];
    if (previous && value > counts[previous.key])
      return {
        key: step.key,
        message: `${step.label} cannot exceed ${previous.label.toLowerCase()} (${counts[previous.key]}).`,
      };
  }
  return null;
}
