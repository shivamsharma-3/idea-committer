import { recommend, scoreChannels, type Intake, type ChannelId } from './channels';
import { type BusinessBrief, objective } from './brief';
export const tactics: Record<ChannelId, string> = {
  linkedin:
    'Look for a recent post describing the problem. Reply with one useful observation and ask before sharing a demo.',
  reddit:
    'Read the community rules. Answer an existing question with a worked example and disclose your connection.',
  cold_email:
    'Use a public business enquiry route that welcomes proposals. Explain why the example fits and ask permission to send it.',
  partners:
    'Ask one organizer to host a short demonstration for their members. Agree on a way to attribute referrals.',
  communities:
    'Ask the moderator where examples belong. Share a practical walkthrough in the approved thread.',
  youtube:
    'Show the original task and the improved result in a short video. Use the problem as the title.',
  seo: 'Publish an answer to one specific search question. Show the steps and link to the next action.',
  x: 'Reply to a relevant public question with a short example. Offer more detail if invited.',
  product_hunt:
    'Prepare a working demo, a clear maker note and a specific question for early testers.',
};
export function suggestions(
  input: Intake & { product: string },
  changes: Partial<BusinessBrief> = {},
): BusinessBrief {
  const buyer = changes.buyer ?? input.audience;
  const goal = changes.goal ?? (input.pricing === 'FREE' ? 'Trial users' : 'Paying customers');
  const channel =
    changes.channel ??
    recommend(
      scoreChannels({
        ...input,
        audience: goal === 'Visitors' || goal === 'Trial users' ? input.audience : buyer,
      }),
    ).primary?.channel ??
    'communities';
  const publish =
    changes.publish ??
    (input.stage === 'NOT_LAUNCHED'
      ? 'A sample page with a pilot invitation'
      : goal === 'Client enquiries'
        ? 'A case study with a consultation request'
        : goal === 'Visitors'
          ? 'A public tutorial with a tagged link'
          : goal === 'Trial users'
            ? 'A demo with one clear activation step'
            : 'A pricing page with one scoped offer and payment terms');
  const venue = changes.venue ?? input.idealUsers.slice(0, 300);
  return {
    buyer,
    goal,
    publish,
    venue,
    channel,
    offer: changes.offer,
    constraints: changes.constraints,
  };
}
export function strategyWeek(
  input: Intake & { product: string; business: BusinessBrief },
  label: string,
  short: boolean,
) {
  const b = input.business;
  const n = short ? 2 : 5;
  const sample =
    input.stage === 'NOT_LAUNCHED' ? 'a clearly labeled prototype' : 'a worked example';
  const action = {
    Visitors: 'Read the walkthrough',
    'Trial users': input.stage === 'NOT_LAUNCHED' ? 'Join a guided pilot' : 'Try the first task',
    'Paying customers': 'Request a paid pilot',
    'Client enquiries': 'Book a short consultation',
  }[b.goal];
  const metric = {
    Visitors: 'unique visits and next-step clicks',
    'Trial users': 'trial starts and first completed actions',
    'Paying customers': 'quotes and payments received',
    'Client enquiries': 'qualified enquiries and calls booked',
  }[b.goal];
  const steps = [
    [
      'Check where demand shows up',
      `Find ${n} recent examples in ${b.venue} where people like ${input.audience} discuss “${input.problem}”. Record the wording and rules for participation. ${b.constraints ? 'Respect these limits — ' + b.constraints : ''}`,
      'Anonymized examples and channel rules',
      'Use the words people use when looking for help.',
    ],
    [
      'Compare the current workaround',
      `Walk through one example using “${input.alternative}”. Compare it with “${input.product}”. Write down one observable difference and what ${b.buyer} would need to trust it.`,
      'A before-and-after comparison',
      'A buyer needs a reason to change an existing habit.',
    ],
    [
      'Make one clear invitation',
      `Prepare ${sample}. Publish it here when ready — ${b.publish}. ${b.offer ? `Use this offer — ${b.offer}. ` : ''}Give it one next step, “${action}”. ${input.stage === 'NOT_LAUNCHED' ? 'Explain what is still in development.' : ''}`,
      'A page draft or a description of the published example',
      'One next step makes interest measurable.',
    ],
    [
      'Reach the right audience',
      `Start in ${b.venue}. ${tactics[b.channel]} Offer “${action}” only where allowed. If promotion is restricted, prepare a draft for moderator review.`,
      'Your example and the context you chose',
      'A relevant answer demonstrates value before requesting attention.',
    ],
    [
      'Test the next step',
      `${objective(b)} Walk through the flow yourself first. Exclude your tests from the numbers. Record zeros if there is no response.`,
      'A completed walkthrough and baseline counts',
      'A broken link or unclear invitation can hide genuine interest.',
    ],
    [
      'Learn where people stopped',
      `Review ${metric}. Ask an interested person what stopped them. If nobody responded, test the message against a second example from ${b.venue}. Change one detail.`,
      'One observation and a revised message',
      'A small change makes the next result easier to interpret.',
    ],
    [
      'Decide what to repeat',
      `Compare ${metric} for ${label}. If few people saw the offer, change distribution. If they saw it and stopped, revise the example or invitation. Pick one test for next week.`,
      'Counts, one conclusion and one next experiment',
      'Separate an audience problem from an offer problem.',
    ],
  ];
  return steps.map(([title, description, deliverable, whyThisTask], i) => ({
    dayNumber: i + 1,
    week: 1,
    title,
    description,
    deliverable:
      i === 0
        ? n + ' distinct public links to relevant discussions or organizations'
        : i === 1
          ? deliverable + '. Confirm the comparison privately and leave out personal details.'
          : deliverable + '. Write at least 15 words without personal details.',
    whyThisTask,
    channel: label,
    proofType: i === 1 ? ('SCREENSHOT' as const) : ('TEXT' as const),
    checks:
      i === 0
        ? [{ type: 'min_urls' as const, count: n }]
        : i === 1
          ? []
          : [{ type: 'min_words' as const, count: 15 }],
    estimatedHours: short ? 0.5 : 1,
    unverifiable: i === 1,
  }));
}
