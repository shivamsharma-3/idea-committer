import type { Opportunity } from '@/lib/market-scan';
export function MarketDetails({ research: r }: { research: Opportunity }) {
  const sample = r.scenario[1]!;
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-muted/50 p-4 text-sm leading-relaxed">
      <p className="text-xs font-medium text-primary">
        {[
          r.sampled ? r.format : r.b2b ? 'B2B' : 'Consumer',
          r.product ? 'Physical product' : null,
          r.monthly ? 'Monthly pilot' : 'One-time offer',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p>
        <b>Why this idea</b> ·{' '}
        {r.sampled
          ? `The feed sample included ${r.authors} accounts asking related questions. ${r.current} posts were from the past year.`
          : `${r.authors} people asked related questions over two years. ${r.current} posts in the past year, ${r.previous} the year before. ${r.trend}.`}
      </p>
      {r.research && (
        <details>
          <summary className="cursor-pointer font-medium">
            Competition · {r.research.saturation} · Customer acquisition · {r.research.acquisition}
          </summary>
          <p className="mt-2">
            {r.research.sellers} publishers in the {r.research.coverage.join(' and ')} sample.{' '}
            {r.research.ratedPaid} paid listings had ratings. These estimates use public questions,
            store activity and competing offers. Sales and acquisition costs are unknown.
          </p>
          {r.research.commercial && (
            <p>
              Commercial evidence · {r.research.commercial.confidence}.{' '}
              {r.research.commercial.chrome.length} matching Chrome listings. Posted budgets do not
              establish payment.
            </p>
          )}
          {r.research.asks.map((a) => (
            <a
              key={a.url}
              className="block underline"
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {a.title}
            </a>
          ))}
        </details>
      )}
      <ul className="space-y-1">
        {r.evidence.slice(0, 3).map((e) => (
          <li key={e.url}>
            <a
              href={e.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-4"
            >
              {e.title}
            </a>
          </li>
        ))}
      </ul>
      <p>
        <b>Test the offer</b> · {r.trial}
      </p>
      <p>{r.equipment}</p>
      <p>
        <b>Example only</b> · {sample.sales} {r.monthly ? 'clients for one month' : 'sales'} at{' '}
        {r.currency} {r.price} bring in {sample.gross}. After {r.startup} setup and {r.variable} per
        sale, {sample.afterCosts} remains before labor, fees and tax.
      </p>
      <p className="text-xs text-muted-foreground">
        {r.proxy ? 'Pricing uses an adjacent product or supplier as a reference. ' : ''}Checked{' '}
        {r.checked.slice(0, 10)}. Questions and listed prices do not establish sales.
      </p>
    </div>
  );
}
