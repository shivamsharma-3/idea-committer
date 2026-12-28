import type { scanSoftware } from './market-scan';
import type { Level } from './purchase-evidence';

type Commercial = Awaited<ReturnType<typeof scanSoftware>>['commercial'];
export function evidenceDigest(c: Commercial) {
  return [
    ...c.privateMarkets.discovery.qualified.map((r) => ({
      name: r.task,
      level: 'Validated opportunity' as const,
      detail: r.accounts + ' distinct purchase-marked accounts · ' + r.products + ' products',
      pilot:
        'These buyers stated the same purchase purpose. Verify the opportunity with another customer before building.',
      sources: r.sources.map((s) => ({
        label: s.product + ' · ' + s.date,
        url: s.url,
      })),
    })),
    ...(c.privateMarkets.discovery.sharedJobs ?? []).map((j) => ({
      name: j.job,
      level: 'Market evidence' as const,
      detail: j.accounts + ' buyers across different markets',
      pilot:
        'Check demand in one market before building. These customers described different audiences.',
      sources: j.sources.map((s) => ({ label: s.product + ' · ' + s.date, url: s.url })),
    })),
    ...c.privateMarkets.discovery.semantic.pairs
      .filter((p) => p.kinds.includes('Reported use'))
      .slice(0, 3)
      .map((pair) => ({
        name: pair.tasks.join(' / '),
        level: 'Research lead' as const,
        detail: 'Related wording · ' + pair.score + ' similarity',
        pilot: 'Check the original statements for a shared purchase reason.',
        sources: pair.sources.map((s) => ({
          label: s.product + ' · ' + s.date,
          url: s.url,
        })),
      })),
    ...(c.privateMarkets.paidApps?.leads ?? [])
      .filter((x) => x.kind === 'Purchase purpose')
      .slice(0, 3)
      .map((x) => ({
        name: x.task,
        level: 'Research lead' as const,
        detail: 'Apple review · self-reported purchase',
        pilot: 'Confirm independent purchases for this task before treating it as validated.',
        sources: [{ label: x.product + ' · ' + x.date, url: x.url }],
      })),
    ...c.privateMarkets.discovery.leads
      .filter((r) => r.actionMentions >= 3)
      .slice(0, 5)
      .map((r) => ({
        name: r.phrase,
        level: 'Research lead' as const,
        detail: r.actionMentions + ' purchase-marked accounts mention this action',
        pilot: 'Check whether the action motivated the purchase. This is a recurring phrase only.',
        sources: r.sources.map((s) => ({
          label: s.product + ' · ' + s.date,
          url: s.url,
        })),
      })),
    ...c.privateMarkets.directTasks
      .filter(
        (r) =>
          !c.privateMarkets.discovery.qualified.some((q) => q.sources.some((s) => s.url === r.url)),
      )
      .slice(0, 12)
      .map((r) => ({
        name: r.task,
        level: 'Market evidence' as const,
        detail: r.product + ' · ' + r.kind + ' · one purchase-marked review',
        pilot: r.limitation ?? 'Check the buyer’s workflow before pricing a standalone offer.',
        sources: [{ label: r.date + ' · ' + r.product, url: r.url }],
      })),
    ...c.privateMarkets.charts.offers.slice(0, 5).map((s) => ({
      name: s.task,
      level: s.level,
      detail: s.sales + ' chart sales · ' + s.sellers + ' sellers · CodeCanyon',
      pilot:
        'Marketplace sales may cover many features. Individual buyer motives, renewals and demand for a new version are unknown.',
      sources: s.rows.map((r) => ({
        label: r.name + ' · ' + r.sales + ' sales',
        url: r.url,
      })),
    })),
    ...c.privateMarkets.services.slice(0, 5).map((s) => ({
      name: s.title,
      level: s.level,
      detail: s.sales + ' reported sales · Customer count unknown',
      pilot:
        'Test a fixed scope with one customer. Check current competition and delivery time before quoting.',
      sources: [{ label: 'PeoplePerHour', url: s.url }],
    })),
    ...c.purchases.services.map((s) => ({
      name: s.topic,
      level: s.level,
      detail: s.records.length + ' federal awards · ' + s.buyers + ' buying agencies',
      pilot: s.pilot,
      // One representative payment per agency, no contractor names or descriptions.
      sources: [
        ...new Map(s.records.map((r) => [r.buyer, { label: r.buyer, url: r.url }])).values(),
      ],
    })),
    {
      name: 'Subscription renewal review',
      level: c.audit.level,
      detail:
        c.audit.support.length +
        ' support threads · ' +
        c.audit.requests.length +
        ' possible requests',
      pilot:
        'Check which seats a small team can actually remove before renewal. An audit purchase remains unconfirmed.',
      sources: c.audit.offers.map((o) => ({ label: o.name, url: o.url })),
    },
    ...c.gaps.map((g) => ({
      name: g.topic,
      level: g.level,
      detail: g.evidence.length + ' reviews · ' + g.paidMentions + ' spending reports',
      pilot: g.pilot,
      sources: g.evidence.slice(0, 3).map((f) => ({ label: f.app, url: f.url })),
    })),
    ...c.topics.slice(0, 6).map((t) => ({
      name: t.topic,
      level: t.level,
      detail: t.examples.length + ' freelance briefs',
      pilot: 'Check the brief and bid competition. A posted budget does not confirm a sale.',
      sources: t.examples.slice(0, 3).map((j) => ({ label: 'Open brief', url: j.url })),
    })),
  ] satisfies {
    name: string;
    level: Level;
    detail: string;
    pilot: string;
    sources: { label: string; url: string }[];
  }[];
}
