import Link from 'next/link';
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Mail,
  ChartNoAxesColumnDecreasing,
} from 'lucide-react';

const pages = [
  ['dashboard', 'Overview', LayoutDashboard],
  ['plan', 'Week', CalendarDays],
  ['people', 'People', Users],
  ['messaging', 'Drafts', Mail],
  ['funnel', 'Funnel', ChartNoAxesColumnDecreasing],
] as const;

export function CampaignNav({ current }: { current: (typeof pages)[number][0] }) {
  return (
    <nav
      aria-label="Campaign"
      className="mb-9 flex justify-between border-b sm:justify-start sm:gap-7"
    >
      {pages.map(([id, title, Icon]) => (
        <Link
          href={'/get-users/' + id}
          key={id}
          aria-current={current === id ? 'page' : undefined}
          className="flex flex-col items-center gap-1.5 border-b-2 border-transparent py-3 text-[11px] font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary sm:flex-row sm:gap-2 sm:text-sm"
        >
          <Icon size={16} />
          {title}
        </Link>
      ))}
    </nav>
  );
}
