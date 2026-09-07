/**
 * Where the drop-off actually is.
 *
 * No model. Seven numbers and a set of rules, which is all this needs and is
 * also the only way it can be trusted: the conclusion has to be the same every
 * time you look at the same funnel, and it has to be willing to say the thing
 * a marketing tool never says.
 *
 * That thing is: **stop marketing.** A funnel with strong reply rates and zero
 * retention does not have an acquisition problem, and every product in this
 * category will happily sell more outreach to somebody whose real fault is that
 * nobody comes back. Naming it is the most valuable output here, and it costs
 * nothing but the nerve to write the rule.
 */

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
      detail: `You have contacted ${funnel.contacted} ${funnel.contacted === 1 ? 'person' : 'people'}. Under ${MIN_SAMPLE}, every ratio here is one or two individuals having a busy week, and reading it as a pattern will send you rewriting a message that was fine.`,
      action:
        remaining === MIN_SAMPLE
          ? 'Contact 20 people before judging the channel.'
          : `Contact ${remaining} more ${remaining === 1 ? 'person' : 'people'} before judging the channel.`,
      productProblem: false,
    };
  }

  /*
   * The product check runs BEFORE the acquisition checks, deliberately.
   *
   * If people are trying it and not coming back, every stage above that is
   * working and adding more of it makes the leak bigger, not smaller.
   */
  const reachedDemos = funnel.trials >= 3;
  const trialConversion = funnel.trials > 0 ? funnel.active / funnel.trials : null;

  if (reachedDemos && trialConversion !== null && trialConversion < 0.25) {
    return {
      stages,
      bottleneck: 'active',
      headline: 'Calls and demos are happening. People are not converting to users.',
      detail: `${funnel.contacted} contacted, ${funnel.replied} replied, ${funnel.trials} demos booked, but only ${funnel.active} actually tested or tried it. Getting them on a call is working; the onboarding sprint or offer needs work.`,
      action:
        'Ask the people who completed a demo or call what prevented them from testing it immediately. Do not pitch another lead until you know.',
      productProblem: true,
    };
  }

  // ---- Acquisition, stage by stage ----------------------------------------
  if (funnel.replied / funnel.contacted < 0.1) {
    return {
      stages,
      bottleneck: 'replied',
      headline: 'Almost nobody is replying.',
      detail: `${funnel.replied} replies from ${funnel.contacted} messages. At that rate the message is the problem, not the volume - either it reads as a pitch, or the people receiving it do not have the problem you are describing.`,
      action:
        'Rewrite the opening line so it references something specific about that clinic or person, and send 5 personalized emails by hand.',
      productProblem: false,
    };
  }

  if (funnel.replied >= 5 && funnel.conversations / funnel.replied < 0.35) {
    return {
      stages,
      bottleneck: 'conversations',
      headline: 'People reply, then it goes quiet.',
      detail: `${funnel.replied} replied but only ${funnel.conversations} turned into an ongoing conversation. That gap is usually the second message: a reply gets answered with a pitch, and the person stops.`,
      action: 'Reply with a single question about their current workflow, not a description of your product.',
      productProblem: false,
    };
  }

  if (funnel.conversations >= 4 && funnel.trials / funnel.conversations < 0.25) {
    return {
      stages,
      bottleneck: 'trials',
      headline: 'Good conversations, no discovery calls or demos booked.',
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
      headline: 'Demos booked, but nobody tests the product.',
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
      detail: `${funnel.active} people tested it and none are paying. That is a real milestone, not a failure - it means the utility is proven and the commercial ask has not been made, or was easy to defer.`,
      action: 'Ask three active trial users directly what it would take for them to commit to paying this month.',
      productProblem: false,
    };
  }

  // ---- Working -------------------------------------------------------------
  return {
    stages,
    bottleneck: null,
    headline: 'Nothing is obviously broken.',
    detail: `${funnel.contacted} contacted, ${funnel.replied} replied, ${funnel.conversations} in conversation, ${funnel.trials} demos booked, ${funnel.active} tried it, ${funnel.paying} paying. No stage is losing people faster than healthy benchmarks.`,
    action: 'Do more of exactly what you did. Volume is the right lever when the rates are healthy.',
    productProblem: false,
  };
}
