import { Prisma, Difficulty, IdeaCategory, UpfrontCost, TimeToFirstDollar } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { handler, ok } from '@/lib/api';
import { bucketQuitReasons } from '@/lib/ideas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The idea library grid (Tab A).
 *
 * Quit data ships with every card by design: the whole premise is that seeing
 * "12 tried, 8 quit" before you commit is more useful than discovering it on
 * day 19. Reasons are bucketed and never attributable to a person.
 */

const SORTS = {
  popular: [{ attemptCount: 'desc' }, { name: 'asc' }],
  easiest: [{ difficulty: 'asc' }, { attemptCount: 'desc' }],
  fastest: [{ timeToFirstDollar: 'asc' }, { attemptCount: 'desc' }],
  newest: [{ createdAt: 'desc' }],
} satisfies Record<string, Prisma.IdeaLibraryOrderByWithRelationInput[]>;

export type IdeaSort = keyof typeof SORTS;

function enumParam<T extends Record<string, string>>(
  value: string | null,
  enumObject: T,
): T[keyof T] | undefined {
  if (!value) return undefined;
  return Object.values(enumObject).includes(value) ? (value as T[keyof T]) : undefined;
}

export const GET = handler(async (req) => {
  const url = new URL(req.url);
  const params = url.searchParams;

  const take = Math.min(48, Math.max(1, Math.floor(Number(params.get('limit'))) || 24));
  const offset = Number(params.get('offset'));
  const skip = Number.isSafeInteger(offset) ? Math.max(0, offset) : 0;
  const sortKey = (params.get('sort') ?? 'popular') as IdeaSort;
  const orderBy: Prisma.IdeaLibraryOrderByWithRelationInput[] = [
    ...(Object.hasOwn(SORTS, sortKey) ? SORTS[sortKey] : SORTS.popular),
    { id: 'asc' },
  ];

  const search = params.get('q')?.trim();
  const mode = params.get('mode');
  const skills = params.getAll('skill').filter(Boolean);

  const where: Prisma.IdeaLibraryWhereInput = {
    isActive: true,
    ...(mode && ['remote','local','hybrid'].includes(mode)?{workMode:mode}:{}),
    ...(enumParam(params.get('category'), IdeaCategory) && {
      category: enumParam(params.get('category'), IdeaCategory),
    }),
    ...(enumParam(params.get('difficulty'), Difficulty) && {
      difficulty: enumParam(params.get('difficulty'), Difficulty),
    }),
    ...(enumParam(params.get('cost'), UpfrontCost) && {
      upfrontCost: enumParam(params.get('cost'), UpfrontCost),
    }),
    ...(enumParam(params.get('ttfd'), TimeToFirstDollar) && {
      timeToFirstDollar: enumParam(params.get('ttfd'), TimeToFirstDollar),
    }),
    ...(skills.length ? { requiredSkills: { hasSome: skills } } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [ideas, total] = await Promise.all([
    prisma.ideaLibrary.findMany({
      where,
      orderBy,
      take,
      skip,
      include: {
        quitReasons: {
          select: { reason: true, category: true },
          take: 50,
          orderBy: { createdAt: 'desc' },
        },
      },
    }),
    prisma.ideaLibrary.count({ where }),
  ]);

  return ok({
    total,
    ideas: ideas.map(({ quitReasons, ...idea }) => ({
      ...idea,
      quitBreakdown: bucketQuitReasons(quitReasons),
    })),
  });
});
