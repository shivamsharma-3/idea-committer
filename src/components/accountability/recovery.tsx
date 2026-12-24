import { Control } from './control';
import { RotateCcw } from 'lucide-react';

export function Recovery({
  sprintId,
  undo,
  timezone,
}: {
  sprintId: string;
  undo: { id: string; used: boolean; expiresAt: Date } | null;
  timezone: string;
}) {
  if (!undo || undo.used || undo.expiresAt <= new Date()) return null;
  return (
    <aside className="mt-6 max-w-2xl rounded-2xl border border-primary/25 bg-primary/[.05] p-5">
      <p className="eyebrow flex items-center gap-2">
        <RotateCcw size={15} />
        Time to reconsider
      </p>
      <h2 className="display mt-3 text-2xl">Want to pick up where you left off?</h2>
      <p className="mb-4 mt-2 text-sm leading-relaxed text-muted-foreground">
        Restore by{' '}
        {undo.expiresAt.toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: timezone,
          timeZoneName: 'short',
        })}
        . Your existing schedule resumes and any Wall entry for this sprint disappears.
      </p>
      <Control action="restore" id={undo.id} sprintId={sprintId} />
    </aside>
  );
}
