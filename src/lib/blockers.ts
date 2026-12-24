import type { StallReason } from '@prisma/client';
export const STALL_LABEL: Record<StallReason, string> = {
  TOO_DIFFICULT: 'Too difficult',
  NOT_ENOUGH_TIME: 'Too little time',
  WRONG_TASK: 'Wrong task',
  IDEA_CHANGED: 'Idea changed',
  EXTERNAL_BLOCKER: 'Outside blocker',
  LOST_MOTIVATION: 'Lost motivation',
};
export const RECOVERY: Record<StallReason, { step: string; example: string }> = {
  NOT_ENOUGH_TIME: {
    step: 'Make the next task fit 15 minutes.',
    example:
      'For a newsletter, write the subject line and three bullet points. Leave the full draft for tomorrow.',
  },
  TOO_DIFFICULT: {
    step: 'Practice the hardest part on a small example.',
    example:
      'Before building a checkout, run through one order by hand and list the steps that need work.',
  },
  WRONG_TASK: {
    step: 'Choose a task that tests your biggest assumption.',
    example:
      'Before polishing a landing page, ask one potential customer how they solve the problem today.',
  },
  EXTERNAL_BLOCKER: {
    step: 'Pick a step you can finish on your own.',
    example: 'While you wait for a supplier, write a backup plan and choose a date to switch.',
  },
  IDEA_CHANGED: {
    step: 'Write down what changed.',
    example:
      'Finish the sentence “I used to believe …, then I learned …” and use it to choose one smaller test.',
  },
  LOST_MOTIVATION: {
    step: 'Give someone a small result to look for.',
    example: 'Pick one thing you can show a friend tomorrow, even if it’s only a sketch.',
  },
};
