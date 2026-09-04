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
  { key: 'conversations', label: 'Real conversations', healthy: 0.5 },
  { key: 'trials', label: 'Tried it', healthy: 0.4 },
  { key: 'active', label: 'Came back', healthy: 0.3 },
  { key: 'paying', label: 'Paying', healthy: 0.2 },
];

/** Below this, a ratio is noise rather than a rate. */
const MIN_SAMPLE = 8;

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
    return {
      stages,
      bottleneck: null,
      headline: 'Too early to diagnose.',
      detail: `You have contacted ${funnel.contacted} ${funnel.contacted === 1 ? 'person' : 'people'}. Under ${MIN_SAMPLE}, every ratio here is one or two individuals having a busy week, and reading it as a pattern will send you rewriting a message that was fine.`,
      action: `Contact ${MIN_SAMPLE - funnel.contacted} more people before changing anything.`,
      productProblem: false,
    };
  }

  /*
   * The product check runs BEFORE the acquisition checks, deliberately.
   *
   * If people are trying it and not coming back, every stage above that is
   * working and adding more of it makes the leak bigger, not smaller. Checking
   * acquisition first would find a "low reply rate" somewhere and send them off
   * to fix the wrong thing - which is exactly what a tool that sells marketing
   * is incentivised to do.
   */
  const reachedProduct = funnel.trials >= 3;
  const retention = funnel.trials > 0 ? funnel.active / funnel.trials : null;

  if (reachedProduct && retention !== null && retention < 0.25) {
    return {
      stages,
      bottleneck: 'active',
      headline: 'Your acquisition is working. Your product is not keeping people.',
      detail: `${funnel.contacted} contacted, ${funnel.replied} replied, ${funnel.trials} tried it, ${funnel.active} came back. Getting people to try it is the part you have solved. More outreach now just pours more people through the same gap.`,
      action:
        'Talk to the people who tried it and did not return. Ask what they expected and what they got instead. Do not send another message until you know.',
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
        'Rewrite the opening line so it references something specific that person said or did, and send ten. Change one thing, not everything.',
      productProblem: false,
    };
  }

  if (funnel.replied >= 5 && funnel.conversations / funnel.replied < 0.35) {
    return {
      stages,
      bottleneck: 'conversations',
      headline: 'People reply, then it goes quiet.',
      detail: `${funnel.replied} replied but only ${funnel.conversations} turned into a real conversation. That gap is usually the second message: a reply gets answered with a pitch, and the person stops.`,
      action: 'Reply with a question about their situation, not a description of your product.',
      productProblem: false,
    };
  }

  if (funnel.conversations >= 5 && funnel.trials / funnel.conversations < 0.3) {
    return {
      stages,
      bottleneck: 'trials',
      headline: 'Good conversations, nobody tries it.',
      detail: `${funnel.conversations} real conversations and ${funnel.trials} people actually tried it. People are willing to talk to you and not willing to act, which usually means the thing you described is not the thing they were complaining about.`,
      action:
        'In the next conversation, ask what they would need it to do before it was worth ten minutes. Then read your own pitch against the answer.',
      productProblem: false,
    };
  }

  if (funnel.active >= 3 && funnel.paying === 0 && funnel.active >= 3) {
    return {
      stages,
      bottleneck: 'paying',
      headline: 'People use it. Nobody pays.',
      detail: `${funnel.active} people came back and none are paying. That is a real result, not a failure - it means the thing works and the ask has not been made, or has been made in a way that is easy to decline.`,
      action: 'Ask three returning users directly what they would pay. Not whether they would.',
      productProblem: false,
    };
  }

  // ---- Working -------------------------------------------------------------
  return {
    stages,
    bottleneck: null,
    headline: 'Nothing is obviously broken.',
    detail: `${funnel.contacted} contacted, ${funnel.replied} replied, ${funnel.conversations} conversations, ${funnel.trials} tried it, ${funnel.active} came back, ${funnel.paying} paying. No stage is losing people faster than it should.`,
    action: 'Do more of exactly what you did. Volume is the right lever when the rates are fine.',
    productProblem: false,
  };
}
