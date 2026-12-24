import {
  AntiCharityCategory,
  Difficulty,
  IdeaCategory,
  PrismaClient,
  TimeToFirstDollar,
  UpfrontCost,
} from '@prisma/client';

import { z } from 'zod';
import snapshot from './ideas.public.json';

const prisma = new PrismaClient();

// Public descriptions and sources only. Each installation keeps its own activity.
const IDEAS = z
  .array(
    z
      .object({
        name: z.string().min(1),
        description: z.string().min(1),
        category: z.nativeEnum(IdeaCategory),
        difficulty: z.nativeEnum(Difficulty),
        timeToFirstDollar: z.nativeEnum(TimeToFirstDollar),
        upfrontCost: z.nativeEnum(UpfrontCost),
        requiredSkills: z.array(z.string()),
        source: z.string(),
        sourceUrl: z.union([
          z.literal(''),
          z
            .string()
            .url()
            .regex(/^https?:\/\//),
        ]),
        successExamples: z.array(
          z.object({
            name: z.string(),
            url: z.string().url().optional(),
            description: z.string().optional(),
          }),
        ),
      })
      .strict(),
  )
  .min(1)
  .parse(snapshot);
if (new Set(IDEAS.map((row) => row.name)).size !== IDEAS.length)
  throw Error('Duplicate catalog entry');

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
      await prisma.ideaLibrary.create({ data: idea });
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
