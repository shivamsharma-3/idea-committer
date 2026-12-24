import type { ExecutionTask, Sprint } from '@prisma/client';

type Day = Pick<ExecutionTask, 'status'> & Partial<Pick<ExecutionTask, 'missedAt'>>;
type Run = Pick<Sprint, 'status' | 'quitAt'>;

// Quitting closes every open task with the same timestamp. Those rows are
// restored together and should never be treated as missed check-ins.
export function closedByQuit(day: Day, sprint: Run) {
  return (
    day.status === 'MISSED' &&
    sprint.status === 'QUIT' &&
    sprint.quitAt !== null &&
    day.missedAt?.getTime() === sprint.quitAt.getTime()
  );
}

// This is a record of evidence. The scheduling engine has separate rules for skips.
export function recordedProgress(days: Day[], sprint?: Run) {
  let completed = 0,
    skipped = 0,
    missed = 0;
  for (const day of days) {
    if (day.status === 'COMPLETED') completed++;
    if (day.status === 'OVERRIDDEN') skipped++;
    if (day.status === 'MISSED' && (!sprint || !closedByQuit(day, sprint))) missed++;
  }
  return { completed, skipped, missed, total: days.length };
}
