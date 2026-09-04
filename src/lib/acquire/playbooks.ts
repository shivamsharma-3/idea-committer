import type { ChannelId } from './channels';

/**
 * How each channel actually works, written down once.
 *
 * Static content, and that is the point rather than the compromise. A model
 * asked to explain Reddit's self-promotion norms will improvise them, and the
 * improvisation is confident and wrong in the specific way that gets somebody
 * banned from the one subreddit their buyers are in. These are rules with
 * consequences, so they are written by a person and reviewed by a person.
 *
 * It also costs nothing, which is what makes it affordable to give every user
 * all nine rather than the two they were scored into.
 */

export type Playbook = {
  /** What the channel is for, in one line. */
  premise: string;
  /** The thing that gets you removed, banned, or quietly filtered. */
  banRule: string;
  /** The first three moves, in order. Each one leaves something behind. */
  firstMoves: string[];
  /** What a good week here looks like, in numbers. */
  goodWeek: string;
  /** The way people usually waste a month on this channel. */
  commonFailure: string;
  /** When this channel is the wrong answer, stated plainly. */
  wrongWhen: string;
};

export const PLAYBOOKS: Record<ChannelId, Playbook> = {
  reddit: {
    premise:
      'People describe their problems here in their own words, in public, with a date on them. That is a search index of your buyers, and it is why Reddit beats channels with more traffic.',
    banRule:
      'Most subreddits remove self-promotion on sight, and many auto-remove any post from an account with low subreddit karma. The rule is not "do not link" - it is that a link from somebody with no history reads as spam whatever it points at. Comment for a week before you post anything of your own.',
    firstMoves: [
      'Find the two or three subreddits where the problem is discussed, not the ones named after your category. People with billing problems are in their industry sub, not r/SaaS.',
      'Answer three questions properly with no link at all. The answer has to be useful if your product did not exist.',
      'Only then, when somebody describes exactly what you built, say what you built and link it - once, at the end, framed as "I made this because I had it too".',
    ],
    goodWeek:
      '20 threads found and saved, 3 substantive comments posted, 1 of them linking to you.',
    commonFailure:
      'Posting a launch announcement to five subreddits on day one, getting removed from four, and concluding Reddit does not work.',
    wrongWhen:
      'Your buyers are enterprise procurement, or a profession that does not use Reddit. Look at whether the problem is actually discussed there before spending a week.',
  },

  linkedin: {
    premise:
      'The only channel where your buyer has a searchable job title. If you can name the role, you can list the actual humans holding it, which no other channel gives you.',
    banRule:
      'Connection requests with a pitch attached get ignored and, at volume, get your account restricted. LinkedIn limits you to roughly 100 connection requests a week and will throttle accounts with a low acceptance rate. Automation tools are against the terms and are detected.',
    firstMoves: [
      'Search by title plus the industry, and save 20 people who genuinely match. Not 200.',
      'Send the connection request with no note, or a note that mentions something they posted. Never a pitch.',
      'Once they accept, ask one question about how they handle the problem today. Do not send a link in the first message.',
    ],
    goodWeek: '20 profiles saved, 15 requests sent, 5 accepted, 3 real replies.',
    commonFailure:
      'The "I see you are a Head of Support, would you like a demo" message, sent to 200 people, which produces zero replies and a restricted account.',
    wrongWhen:
      'You sell to consumers, or to people who do not maintain a professional profile - students, hobbyists, indie developers.',
  },

  communities: {
    premise:
      'Discord servers, Slack groups and old-fashioned forums where a specific profession already gathers. Smaller than Reddit and far higher intent, because membership is itself a qualification.',
    banRule:
      'Nearly all of them ban promotion outside a designated channel, and the ban is usually permanent and silent. Many have a rule that you cannot link your own product until you have been a member for some period. Read the pinned rules before your first message - this is the channel where people most often burn their only chance.',
    firstMoves: [
      'Find the two communities where your buyers actually are. Ask one person in your network which they are in; guessing wastes a week.',
      'Introduce yourself in the intro channel as what you do, not what you sell.',
      'Answer questions for a week. Post in the promo channel only after that, and only if there is one.',
    ],
    goodWeek: '2 communities joined, 5 questions answered, 2 conversations started in DMs.',
    commonFailure:
      'Joining eight servers, posting the same launch message in each, and being banned from the two that mattered.',
    wrongWhen:
      'You need volume fast. These are the highest-intent and slowest channel there is, and a week is barely the introduction.',
  },

  cold_email: {
    premise:
      'The only channel that works without the buyer being anywhere in particular. If you can name the companies, you can reach them.',
    banRule:
      'Volume from a new domain gets you into spam permanently, and it damages the domain your product runs on. Send from a separate domain, never your main one. Under CAN-SPAM and GDPR you need a real physical address and a working unsubscribe, and in the EU you need a lawful basis for contacting a person at all.',
    firstMoves: [
      'Build a list of 20 companies where you can name the specific person and the specific reason.',
      'Write one email, and make the first line about them - something they published, shipped or said. If you cannot write that line, they do not belong on the list.',
      'Send 5 a day by hand. Not 200 through a tool.',
    ],
    goodWeek: '20 companies researched, 25 emails sent by hand, 3 replies.',
    commonFailure:
      'Buying a list of 5,000 addresses, sending a templated sequence, getting a 0.2% reply rate and a burnt domain.',
    wrongWhen:
      'You sell to consumers. Cold email to individuals is both ineffective and, in most of Europe, unlawful.',
  },

  product_hunt: {
    premise:
      'One day of concentrated attention from people who like trying new products. Good for a first hundred sign-ups and for social proof; not a durable channel.',
    banRule:
      'Asking directly for upvotes is against the rules and gets launches removed or ranked down. Vote rings are detected. You can tell people you launched; you cannot tell them to upvote.',
    firstMoves: [
      'Be present in the community for a few weeks before you launch. A launch from a brand new account ranks badly.',
      'Prepare the assets properly - the first comment matters more than the tagline, and it should say why you built it.',
      'Launch on a Tuesday or Wednesday, early, and answer every comment that day.',
    ],
    goodWeek: 'One launch, 100+ visitors, 20 sign-ups, and 5 conversations from the comments.',
    commonFailure:
      'Treating it as the launch strategy rather than one day inside it, then having no plan for day two.',
    wrongWhen:
      'Your buyers are not technology-adopters. A launch here reaches founders and developers, whatever you sell.',
  },

  x: {
    premise:
      'Fast, public, and good for finding people mid-complaint. Works well if you already have an audience and poorly if you do not.',
    banRule:
      'Bulk unsolicited replies and DMs get accounts limited quickly. Search-and-reply at volume looks identical to spam from the outside, because mostly it is.',
    firstMoves: [
      'Search the phrases people use when they have this problem, and reply usefully to three of them. No link.',
      'Post about the problem, not the product, and do it consistently rather than once.',
      'Talk to the people who reply. That is where the conversations actually happen.',
    ],
    goodWeek: '3 useful replies, 2 posts, 5 conversations in DMs with people who replied first.',
    commonFailure:
      'Announcing the launch to 40 followers and concluding nobody wants it.',
    wrongWhen:
      'You have no audience and need users this month. Building one here takes quarters, not weeks.',
  },

  seo: {
    premise:
      'People typing the problem into a search engine at the moment they have it. The highest-intent traffic there is, and the slowest to arrive.',
    banRule:
      'No ban rule, but a real time rule: a new domain does not rank for months regardless of the writing. Anyone promising otherwise is selling something.',
    firstMoves: [
      'Write the one page that answers the exact question your buyers search. Not a blog - the answer.',
      'Make it genuinely the best answer on the page, including the part where you say when not to use your product.',
      'Publish it and leave it. Then go do a channel that works this month.',
    ],
    goodWeek: 'One page published that you would send to a customer unprompted.',
    commonFailure:
      'Publishing twenty thin articles for keywords, ranking for none of them, and losing a quarter.',
    wrongWhen:
      'You need users now, or nobody searches for this yet. A brand new category has no search volume by definition.',
  },

  youtube: {
    premise:
      'The best channel for anything that has to be seen to be understood, and the only one where the content keeps working years later.',
    banRule:
      'No promotion rule to speak of, but the effort rule is severe: a video is a day of work and most get almost no views for months.',
    firstMoves: [
      'Record one screen capture showing the problem being solved, start to finish, unedited.',
      'Title it as the problem, in the words someone would search - not as your product name.',
      'Put it in the answer next time somebody asks. The first views come from you sending it, not from the algorithm.',
    ],
    goodWeek: 'One video published and sent to 10 people directly.',
    commonFailure:
      'A polished launch trailer nobody searches for, and no second video.',
    wrongWhen:
      'The product is easy to explain in a sentence. Then a video costs a day and communicates less than the sentence.',
  },

  partners: {
    premise:
      'Somebody who already has your buyers, introducing you. The fastest route to trust and the hardest to arrange from nothing.',
    banRule:
      'No formal rule, but one hard reality: nobody introduces you to their audience before you have shown the thing works. Asking too early spends a relationship you needed.',
    firstMoves: [
      'List the five people or products that already serve your buyers and are not competitors.',
      'Be useful to one of them first, with no ask attached.',
      'Propose something specific that helps their audience - a piece of work, a joint guide - rather than asking for a mention.',
    ],
    goodWeek: '5 partners listed, 2 approached, 1 conversation.',
    commonFailure:
      'Emailing twenty newsletter authors asking to be featured, on day one, with no traction to point at.',
    wrongWhen:
      'You have no users yet. There is nothing to introduce, and the ask lands as a favour request.',
  },
};

/** The playbook for a channel, or null for an id we have no content for. */
export function playbookFor(channel: ChannelId | null | undefined): Playbook | null {
  return channel ? (PLAYBOOKS[channel] ?? null) : null;
}
