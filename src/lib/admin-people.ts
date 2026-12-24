import { Prisma, SprintStatus } from '@prisma/client';
import { prisma } from './prisma';
import { recordedProgress } from './accountability';
import { z } from 'zod';

export const filterSchema = z
  .object({
    query: z.string().trim().max(180).default(''),
    filter: z
      .enum([
        'all',
        'active',
        'paused',
        'review',
        'unstarted',
        'restricted',
        'completed',
        'quit',
        'campaign',
      ])
      .default('all'),
    sort: z.enum(['newest', 'oldest', 'activity']).default('newest'),
    cursor: z.string().uuid().nullish(),
    take: z.number().int().min(1).max(100).default(20),
  })
  .strict();

// Account erasure keeps an anonymous record to preserve past outcomes.
export const visibleAccount = { NOT: { email: { endsWith: '@deleted.invalid' } } };

const whereFor = (filter: string): Prisma.UserWhereInput => {
  switch (filter) {
    case 'active':
      return { sprints: { some: { status: 'ACTIVE' } } };
    case 'paused':
      return { sprints: { some: { status: 'PAUSED' } } };
    case 'completed':
      return { sprints: { some: { status: 'COMPLETED' } } };
    case 'quit':
      return { sprints: { some: { status: 'QUIT' } } };
    case 'review':
      return { sprints: { some: { status: 'ACTIVE', reviewOpenedAt: { not: null } } } };
    case 'unstarted':
      return { sprints: { none: { status: { not: 'SETUP' } } } };
    case 'restricted':
      return { bannedAt: { not: null } };
    case 'campaign':
      return { campaigns: { some: { status: 'ACTIVE' } } };
    default:
      return {};
  }
};

export function maskedEmail(value: string) {
  const [name, host] = value.split('@');
  return (name?.slice(0, 2) || '') + '•••@' + (host?.slice(0, 1) || '') + '•••';
}

export async function loadPeople(input: z.input<typeof filterSchema> = {}) {
  const { take, cursor, query, filter, sort } = filterSchema.parse(input);
  const where: Prisma.UserWhereInput = {
    ...visibleAccount,
    ...whereFor(filter),
    ...(query
      ? {
          OR: [
            { email: { contains: query.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } },
            { id: query },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [
        sort === 'activity'
          ? { lastActiveAt: 'desc' }
          : { createdAt: sort === 'oldest' ? 'asc' : 'desc' },
        { id: 'asc' },
      ],
      select: {
        id: true,
        email: true,
        createdAt: true,
        lastActiveAt: true,
        bannedAt: true,
        timezone: true,
        sessionEpoch: true,
        banLiftDate: true,
        banStatus: true,
        dailyOptOut: true,
        recoveryOptOut: true,
        marketingOptOut: true,
        remindersMutedUntil: true,
        _count: { select: { campaigns: true } },
        sprints: {
          where: { status: { not: 'SETUP' } },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            status: true,
            currentDay: true,
            totalDuration: true,
            intensityLevel: true,
            quitAt: true,
            reviewOpenedAt: true,
            startDate: true,
            updatedAt: true,
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);
  const page = rows.slice(0, take).map((user) => ({
    user,
    current:
      user.sprints.find((s) => s.status === 'ACTIVE' || s.status === 'PAUSED') ?? user.sprints[0],
  }));
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: { in: page.flatMap((p) => (p.current ? [p.current.id] : [])) } },
    select: { status: true, missedAt: true, sprintId: true },
  });
  const people = page.map(({ user, current }) => {
    const progress = recordedProgress(
      tasks.filter((t) => t.sprintId === current?.id),
      current,
    );
    return {
      id: user.id,
      email: maskedEmail(user.email),
      createdAt: user.createdAt.toISOString(),
      lastActiveAt: user.lastActiveAt.toISOString(),
      bannedAt: user.bannedAt?.toISOString() ?? null,
      version: user.sessionEpoch,
      timezone: user.timezone,
      cooldownUntil:
        user.banStatus === 'BANNED' && user.banLiftDate && user.banLiftDate > new Date()
          ? user.banLiftDate.toISOString()
          : null,
      campaigns: user._count.campaigns,
      sprintCount: user.sprints.length,
      finished: user.sprints.filter((s) => s.status === SprintStatus.COMPLETED).length,
      daily: !user.dailyOptOut,
      recovery: !(user.recoveryOptOut ?? user.marketingOptOut),
      mutedUntil: user.remindersMutedUntil?.toISOString() ?? null,
      current: current
        ? {
            id: current.id,
            status: current.status,
            intensityLevel: current.intensityLevel,
            currentDay: current.currentDay,
            totalDuration: current.totalDuration,
            done: progress.completed,
            missed: progress.missed,
            skipped: progress.skipped,
            startDate: current.startDate?.toISOString() ?? null,
            review: current.status === 'ACTIVE' && !!current.reviewOpenedAt,
            updatedAt: current.updatedAt.toISOString(),
          }
        : null,
    };
  });
  return { people, total, nextCursor: rows.length > take ? (people.at(-1)?.id ?? null) : null };
}
export type PersonRow = Awaited<ReturnType<typeof loadPeople>>['people'][number];
