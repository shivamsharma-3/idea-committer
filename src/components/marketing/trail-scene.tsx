import { AppWindow, Feather, MailOpen, MapPinned, Send, Smartphone, Users } from 'lucide-react';

const stamps = [MapPinned, Feather, AppWindow, MailOpen, Smartphone, Users, Send];

// A different postmark for each task, printed in the same two inks.
export function TrailScene({ day }: { day: number }) {
  const Stamp = stamps[day]!;
  return (
    <svg aria-hidden="true" viewBox="0 0 174 108" fill="none">
      <g stroke="currentColor" opacity=".27">
        {Array.from({ length: 15 }, (_, i) => (
          <path
            key={i}
            d="M-12 100C40 98 26 32 90 41S132 8 190 17"
            transform={`translate(0 ${i * 6 - 34})`}
            strokeWidth=".75"
          />
        ))}
      </g>
      <g transform="translate(112 54)">
        <circle r="42" fill="var(--paper)" stroke="currentColor" strokeOpacity=".5" />
        <circle
          r="37"
          stroke="currentColor"
          opacity=".68"
          strokeWidth="4"
          strokeDasharray=".95 2.92"
        />
        <circle r="31" stroke="currentColor" opacity=".38" />
        <path d="M-5-31h10m-10 62h10" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
        <Stamp x="-15" y="-15" width="30" height="30" strokeWidth={1.25} />
        <g transform={`rotate(${(day * 360) / 7})`}>
          <circle cy="-37" r="4.2" fill="var(--paper)" />
          <circle cy="-37" r="2.8" fill="var(--gold)" />
        </g>
      </g>
    </svg>
  );
}
