import {
  AntiCharityCategory,
  Difficulty,
  IdeaCategory,
  PrismaClient,
  TimeToFirstDollar,
  UpfrontCost,
} from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Seed data: the curated idea library and the anti-charity list.
 *
 * On the idea library — every entry is a real, well-attested pattern with a
 * public source. Deliberately NOT included: specific revenue claims, named
 * individuals, or "this person made $40k" style proof. Those numbers are
 * unverifiable at seed time and the whole product rests on the library being
 * trustworthy. `source` names where the pattern is documented; verify each URL
 * still resolves before launch, and swap in your own researched examples.
 *
 * successExamples is intentionally empty on every row. Populate it with real,
 * checked products before going live rather than shipping invented ones.
 */

type IdeaSeed = {
  name: string;
  description: string;
  category: IdeaCategory;
  difficulty: Difficulty;
  timeToFirstDollar: TimeToFirstDollar;
  upfrontCost: UpfrontCost;
  requiredSkills: string[];
  source: string;
  sourceUrl: string;
};

const IDEAS: IdeaSeed[] = [
  {
    name: 'Niche job board',
    description:
      'A job board for one narrow role in one narrow industry. Scrape or hand-curate listings, charge employers to post.',
    category: IdeaCategory.SAAS,
    difficulty: Difficulty.INTERMEDIATE,
    timeToFirstDollar: TimeToFirstDollar.TWO_TO_4_WEEKS,
    upfrontCost: UpfrontCost.UNDER_50,
    requiredSkills: ['coding', 'marketing'],
    source: 'IndieHackers',
    sourceUrl: 'https://www.indiehackers.com',
  },
  {
    name: 'Paid newsletter for one industry',
    description:
      'A weekly digest for a profession that has no good single source. Free tier for reach, paid tier for depth.',
    category: IdeaCategory.CONTENT,
    difficulty: Difficulty.BEGINNER,
    timeToFirstDollar: TimeToFirstDollar.TWO_TO_4_WEEKS,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['writing', 'research'],
    source: 'Substack',
    sourceUrl: 'https://substack.com',
  },
  {
    name: 'Notion template pack',
    description:
      'A set of Notion templates for one specific workflow. Sell once, sell repeatedly, no support burden.',
    category: IdeaCategory.TEMPLATE,
    difficulty: Difficulty.BEGINNER,
    timeToFirstDollar: TimeToFirstDollar.UNDER_1_WEEK,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['design', 'writing'],
    source: 'Gumroad',
    sourceUrl: 'https://gumroad.com',
  },
  {
    name: 'Chrome extension that removes one annoyance',
    description:
      'A single-purpose browser extension that fixes one small, universally irritating thing. One-time purchase.',
    category: IdeaCategory.TOOL,
    difficulty: Difficulty.INTERMEDIATE,
    timeToFirstDollar: TimeToFirstDollar.TWO_TO_4_WEEKS,
    upfrontCost: UpfrontCost.UNDER_50,
    requiredSkills: ['coding'],
    source: 'Chrome Web Store',
    sourceUrl: 'https://chromewebstore.google.com',
  },
  {
    name: 'Productised design service',
    description:
      'One design deliverable, one fixed price, one fixed turnaround. No quotes, no scoping calls.',
    category: IdeaCategory.SERVICE,
    difficulty: Difficulty.BEGINNER,
    timeToFirstDollar: TimeToFirstDollar.UNDER_1_WEEK,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['design'],
    source: 'IndieHackers',
    sourceUrl: 'https://www.indiehackers.com',
  },
  {
    name: 'Directory of tools for one job',
    description:
      'A curated, opinionated directory for a specific task. Monetise with listings and affiliate links.',
    category: IdeaCategory.CONTENT,
    difficulty: Difficulty.BEGINNER,
    timeToFirstDollar: TimeToFirstDollar.TWO_TO_4_WEEKS,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['research', 'writing', 'marketing'],
    source: 'Product Hunt',
    sourceUrl: 'https://www.producthunt.com',
  },
  {
    name: 'Micro-SaaS on top of one platform API',
    description:
      'A small tool that fills a gap in a big platform. Distribution comes from the host platform.',
    category: IdeaCategory.SAAS,
    difficulty: Difficulty.ADVANCED,
    timeToFirstDollar: TimeToFirstDollar.ONE_MONTH_PLUS,
    upfrontCost: UpfrontCost.UNDER_50,
    requiredSkills: ['coding', 'api integration'],
    source: 'IndieHackers',
    sourceUrl: 'https://www.indiehackers.com',
  },
  {
    name: 'Cohort-based mini-course',
    description:
      'Teach one narrow skill live to a small group over two weeks. Validates before you build anything.',
    category: IdeaCategory.CONTENT,
    difficulty: Difficulty.INTERMEDIATE,
    timeToFirstDollar: TimeToFirstDollar.ONE_TO_2_WEEKS,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['teaching', 'writing', 'marketing'],
    source: 'Maven',
    sourceUrl: 'https://maven.com',
  },
  {
    name: 'Print-on-demand for one subculture',
    description:
      'Designs aimed at one small community with strong in-group identity. No inventory, no fulfilment.',
    category: IdeaCategory.ECOMMERCE,
    difficulty: Difficulty.BEGINNER,
    timeToFirstDollar: TimeToFirstDollar.ONE_TO_2_WEEKS,
    upfrontCost: UpfrontCost.UNDER_50,
    requiredSkills: ['design', 'marketing'],
    source: 'Printful',
    sourceUrl: 'https://www.printful.com',
  },
  {
    name: 'Cold-email freelance offer',
    description:
      'Pick one service, one target industry, and send a hundred specific, researched emails. Fastest path to a first paying client.',
    category: IdeaCategory.FREELANCE,
    difficulty: Difficulty.BEGINNER,
    timeToFirstDollar: TimeToFirstDollar.UNDER_1_WEEK,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['sales', 'writing'],
    source: 'IndieHackers',
    sourceUrl: 'https://www.indiehackers.com',
  },
  {
    name: 'Data set as a product',
    description:
      'Compile a hard-to-assemble data set and sell access. The work is in the gathering, not the code.',
    category: IdeaCategory.TOOL,
    difficulty: Difficulty.INTERMEDIATE,
    timeToFirstDollar: TimeToFirstDollar.TWO_TO_4_WEEKS,
    upfrontCost: UpfrontCost.UNDER_50,
    requiredSkills: ['data', 'research'],
    source: 'IndieHackers',
    sourceUrl: 'https://www.indiehackers.com',
  },
  {
    name: 'Short-form video channel for one topic',
    description:
      'Daily short videos explaining one narrow subject. Monetise with sponsorship and an eventual product.',
    category: IdeaCategory.CONTENT,
    difficulty: Difficulty.INTERMEDIATE,
    timeToFirstDollar: TimeToFirstDollar.ONE_MONTH_PLUS,
    upfrontCost: UpfrontCost.FREE,
    requiredSkills: ['video', 'writing'],
    source: 'Product Hunt',
    sourceUrl: 'https://www.producthunt.com',
  },
];

const ANTI_CHARITIES = [
  {
    name: 'The Heritage Foundation',
    description: 'Conservative public policy think tank.',
    website: 'https://www.heritage.org',
    donationUrl: 'https://www.heritage.org/donate',
    category: AntiCharityCategory.POLITICAL,
  },
  {
    name: 'Center for American Progress',
    description: 'Progressive public policy think tank.',
    website: 'https://www.americanprogress.org',
    donationUrl: 'https://www.americanprogress.org/donate',
    category: AntiCharityCategory.POLITICAL,
  },
  {
    name: 'Cato Institute',
    description: 'Libertarian think tank advocating minimal government and deregulation.',
    website: 'https://www.cato.org',
    donationUrl: 'https://www.cato.org/donate',
    category: AntiCharityCategory.POLITICAL,
  },
  {
    name: 'Economic Policy Institute',
    description: 'Labour-aligned economic think tank advocating union power and wage regulation.',
    website: 'https://www.epi.org',
    donationUrl: 'https://www.epi.org/donate',
    category: AntiCharityCategory.POLITICAL,
  },
  {
    name: 'Alliance Defending Freedom',
    description: 'Christian legal advocacy organisation litigating on religious liberty.',
    website: 'https://adflegal.org',
    donationUrl: 'https://adflegal.org/donate',
    category: AntiCharityCategory.IDEOLOGICAL,
  },
  {
    name: 'Freedom From Religion Foundation',
    description: 'Secularist organisation litigating to keep religion out of government.',
    website: 'https://ffrf.org',
    donationUrl: 'https://ffrf.org/donate',
    category: AntiCharityCategory.IDEOLOGICAL,
  },
  {
    name: 'American Civil Liberties Union Foundation',
    description: 'Civil liberties litigation across speech, protest and reproductive rights.',
    website: 'https://www.aclu.org',
    donationUrl: 'https://www.aclu.org/donate',
    category: AntiCharityCategory.IDEOLOGICAL,
  },
  {
    name: 'Foundation for Individual Rights and Expression',
    description: 'Free speech organisation defending expression on campus and online.',
    website: 'https://www.thefire.org',
    donationUrl: 'https://www.thefire.org/donate',
    category: AntiCharityCategory.IDEOLOGICAL,
  },
  {
    name: 'Everytown for Gun Safety Support Fund',
    description: 'Gun violence prevention organisation advocating firearms restrictions.',
    website: 'https://www.everytown.org',
    donationUrl: 'https://www.everytown.org/donate',
    category: AntiCharityCategory.CAUSE,
  },
  {
    name: 'NRA Foundation',
    description: 'Charitable arm of the NRA, funding marksmanship and shooting sports.',
    website: 'https://www.nrafoundation.org',
    donationUrl: 'https://www.nrafoundation.org/donate',
    category: AntiCharityCategory.CAUSE,
  },
  {
    name: 'Planned Parenthood Federation of America',
    description: 'Reproductive health provider and advocate for abortion access.',
    website: 'https://www.plannedparenthood.org',
    donationUrl: 'https://www.plannedparenthood.org/donate',
    category: AntiCharityCategory.CAUSE,
  },
  {
    name: 'Students for Life of America',
    description: 'Anti-abortion organisation campaigning for legal restrictions on abortion.',
    website: 'https://studentsforlife.org',
    donationUrl: 'https://studentsforlife.org/donate',
    category: AntiCharityCategory.CAUSE,
  },
  {
    name: 'Competitive Enterprise Institute',
    description: 'Free-market organisation opposing climate and environmental regulation.',
    website: 'https://cei.org',
    donationUrl: 'https://cei.org/donate',
    category: AntiCharityCategory.CAUSE,
  },
  {
    name: 'Greenpeace Fund',
    description: 'Environmental campaigning against fossil fuel extraction and pollution.',
    website: 'https://www.greenpeace.org/usa',
    donationUrl: 'https://www.greenpeace.org/usa/donate',
    category: AntiCharityCategory.CAUSE,
  },
  {
    name: 'People for the Ethical Treatment of Animals',
    description: 'Animal rights organisation campaigning against animal agriculture and testing.',
    website: 'https://www.peta.org',
    donationUrl: 'https://www.peta.org/donate',
    category: AntiCharityCategory.CAUSE,
  },
];

async function main() {
  let ideasCreated = 0;
  let ideasUpdated = 0;

  for (const idea of IDEAS) {
    const existing = await prisma.ideaLibrary.findFirst({ where: { name: idea.name } });
    if (existing) {
      await prisma.ideaLibrary.update({
        where: { id: existing.id },
        data: { ...idea, isActive: true },
      });
      ideasUpdated += 1;
    } else {
      await prisma.ideaLibrary.create({ data: { ...idea, successExamples: [] } });
      ideasCreated += 1;
    }
  }

  let charitiesCreated = 0;
  let charitiesUpdated = 0;

  for (const charity of ANTI_CHARITIES) {
    const existing = await prisma.antiCharity.findFirst({ where: { name: charity.name } });
    if (existing) {
      await prisma.antiCharity.update({
        where: { id: existing.id },
        data: { ...charity, isActive: true },
      });
      charitiesUpdated += 1;
    } else {
      await prisma.antiCharity.create({ data: charity });
      charitiesCreated += 1;
    }
  }

  console.log(
    `Ideas: ${ideasCreated} created, ${ideasUpdated} updated.\n` +
      `Anti-charities: ${charitiesCreated} created, ${charitiesUpdated} updated.\n` +
      'Reminder: successExamples are empty and donation URLs are unverified. Both need a human pass before launch.',
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
