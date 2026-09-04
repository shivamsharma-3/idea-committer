import type { Funnel } from './funnel';

/**
 * One change, one number, one week.
 *
 * The value is not the record-keeping. It is that writing the target down
 * before the week starts is the only version of a target that can turn out to
 * be wrong - a number filled in afterwards always matches what happened, and
 * teaches nothing. Everything here is arithmetic and templates; no model is
 * involved, because a suggestion keyed on the bottleneck is more consistent
 * than one improvised per user.
 */

export type Suggestion = {
  hypothesis: string;
  metric: string;
  target: number;
  /** Why this experiment and not another, given where they are stuck. */
  because: string;
};

/** Below this many attempts, a rate is anecdote. Same floor the funnel uses. */
export const MIN_SAMPLE = 8;

/**
 * What to test next, given where people are dropping out.
 *
 * Each suggestion targets the step *above* the bottleneck, because that is the
 * one you can act on. If nobody replies, the thing to change is the message you
 * send, not the number of people who reply.
 */
export function suggestExperiment(
  bottleneck: keyof Funnel | null,
  funnel: Funnel,
  channel: string | null,
): Suggestion {
  const where = channel ? ` on ${channel}` : '';

  switch (bottleneck) {
    case 'contacted':
      return {
        hypothesis: `If I contact 20 people${where} instead of collecting more names, I will get at least 3 replies.`,
        metric: 'Replies out of 20 messages sent',
        target: 3,
        because:
          'You have found people and not written to them. Nothing downstream can be measured until messages go out, so the only useful experiment is sending them.',
      };

    case 'replied':
      return {
        hypothesis: `If I open every message with the person's own words instead of describing the product, more than 1 in 5 will reply.`,
        metric: 'Replies out of 20 messages sent',
        target: 4,
        because:
          'People are being contacted and not answering. That is a message problem, and the first line is where almost all of it lives.',
      };

    case 'conversations':
      return {
        hypothesis:
          'If I reply with one question instead of a pitch, at least half of the people who answer will keep talking.',
        metric: 'Second exchanges out of 10 replies',
        target: 5,
        because:
          'People answer once and stop. Something in the second message is closing the conversation - usually a link, a demo offer, or a paragraph.',
      };

    case 'trials':
      return {
        hypothesis:
          'If I set it up for them on a call instead of sending a sign-up link, more than half will actually use it.',
        metric: 'People who used it out of 10 conversations',
        target: 5,
        because:
          'You are having real conversations that do not turn into usage. The gap is almost always the first five minutes of the product, not interest.',
      };

    case 'active':
      return {
        hypothesis:
          'If I ask the last 10 people who did not come back what they expected, at least 6 will name the same missing thing.',
        metric: 'People who named the same gap, out of 10 asked',
        target: 6,
        because:
          'This is not an acquisition experiment, because you do not have an acquisition problem. People arrive and leave, and more arrivals will not change that.',
      };

    case 'paying':
      return {
        hypothesis:
          'If I ask the 5 most active users directly what they would pay, at least 2 will name a number rather than deflecting.',
        metric: 'People who named a price, out of 5 asked',
        target: 2,
        because:
          'People use it and do not pay. Asking is faster and more accurate than guessing at a pricing page.',
      };

    default:
      /*
       * No bottleneck named means the sample is too small to read. The
       * experiment is therefore about volume, not about any tactic - running a
       * message test on six sends produces a number that means nothing and a
       * conclusion somebody will act on anyway.
       */
      return {
        hypothesis: `If I contact ${Math.max(MIN_SAMPLE, 20 - funnel.contacted)} more people${where}, the pattern in the funnel will be readable.`,
        metric: 'Total people contacted',
        target: Math.max(20, funnel.contacted + MIN_SAMPLE),
        because: `You have contacted ${funnel.contacted}. Under ${MIN_SAMPLE}, every rate here is one or two people having a busy week, and testing a tactic against it will teach you something false.`,
      };
  }
}

export type Reading = {
  verdict: 'WORKED' | 'FAILED' | 'INCONCLUSIVE';
  headline: string;
  detail: string;
};

/**
 * Reading a finished experiment.
 *
 * The INCONCLUSIVE branch matters more than the other two. Calling an
 * underpowered test a failure is how a channel that would have worked gets
 * abandoned on the evidence of four messages, and the tidy binary is exactly
 * what makes that easy to do.
 */
export function readExperiment(input: {
  target: number;
  actual: number;
  /** How many attempts the number is out of, when known. */
  sample?: number | null;
}): Reading {
  const { target, actual, sample } = input;

  if (sample != null && sample < MIN_SAMPLE) {
    return {
      verdict: 'INCONCLUSIVE',
      headline: 'Too small to read.',
      detail: `${actual} out of ${sample} is not evidence either way. Run it again to at least ${MIN_SAMPLE} before you change anything, and do not record this as a failure - an underpowered test is how a channel that would have worked gets dropped.`,
    };
  }

  if (actual >= target) {
    return {
      verdict: 'WORKED',
      headline: 'It worked. Do more of it.',
      detail: `You predicted ${target} and got ${actual}. The next experiment is not a new idea - it is the same one at twice the volume, to find out whether it holds.`,
    };
  }

  /*
   * Close is not the same as wrong, and saying so prevents the commonest bad
   * decision here: throwing away a tactic that was 80% of the way there in
   * favour of a completely new one, which starts the learning over.
   */
  if (actual >= target * 0.6) {
    return {
      verdict: 'FAILED',
      headline: 'Under target, but not by much.',
      detail: `You predicted ${target} and got ${actual}. That is close enough that the approach is probably right and one part of it is wrong. Change one thing, not everything.`,
    };
  }

  return {
    verdict: 'FAILED',
    headline: 'It did not work.',
    detail: `You predicted ${target} and got ${actual}. That is far enough off that the assumption behind it was wrong, rather than the execution. Write down which assumption before you pick the next test.`,
  };
}
