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
export const MIN_SAMPLE = 20;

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
        hypothesis: `If I open every message with their specific clinic, role, or words instead of describing the product, more than 1 in 5 will reply.`,
        metric: 'Replies out of 20 messages sent',
        target: 4,
        because:
          'People are being contacted and not answering. That is a message problem, and the first line is where almost all of it lives.',
      };

    case 'conversations':
      return {
        hypothesis:
          'If I reply with one specific question about their current workflow instead of a pitch, at least half of the people who answer will keep talking.',
        metric: 'Second exchanges out of 10 replies',
        target: 5,
        because:
          'People answer once and stop. Something in the second message is closing the conversation - usually a link, a generic pitch, or a wall of text.',
      };

    case 'trials':
      return {
        hypothesis:
          'If I invite engaged contacts to a 15-minute diagnostic call instead of sending a link, at least 3 will book a call.',
        metric: 'Discovery calls booked out of 10 conversations',
        target: 3,
        because:
          'You are having real conversations that do not turn into calls. Proposing a concrete diagnostic walkthrough converts far better than an open-ended invite.',
      };

    case 'active':
      return {
        hypothesis:
          'If I onboard them live on the call rather than sending a self-serve link, at least 3 out of 5 will test the product.',
        metric: 'Completed trials out of 5 demos',
        target: 3,
        because:
          'Calls are booked, but self-serve trial conversion has friction. Live guided setup turns interest into active usage.',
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

    default: {
      const needed = Math.max(1, 20 - funnel.contacted);
      return {
        hypothesis: `If I contact ${funnel.contacted === 0 ? '20 people' : `${needed} more people`}${where}, the pattern in the funnel will be readable.`,
        metric: 'Total people contacted',
        target: 20,
        because: `You have contacted ${funnel.contacted}. Under 20, every rate here is one or two people having a busy week, and testing a tactic against it will teach you something false.`,
      };
    }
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
