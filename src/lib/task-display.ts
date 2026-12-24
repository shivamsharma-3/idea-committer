import type { ProofKind, TaskStatus } from '@prisma/client';

export const proofLabel: Record<ProofKind, string> = {
  REPO: 'Repository link',
  URL: 'Live link',
  VIDEO: 'Video link',
  DOCUMENT: 'Document or notes',
  HUMAN: 'Written update',
};

export const taskLabel: Record<TaskStatus, string> = {
  COMPLETED: 'Completed',
  OVERRIDDEN: 'Skipped',
  MISSED: 'Missed',
  LOCKED: 'Locked',
  UNLOCKED: 'Open',
  IN_PROGRESS: 'In progress',
  DISPUTED: 'New approach',
};

export function estimate(hours: number) {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} min`;
  return [`${Math.floor(minutes / 60)} hr`, minutes % 60 ? `${minutes % 60} min` : '']
    .join(' ')
    .trim();
}

export function sprintTime(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(value);
}
