import type { Publication } from './cloud-research';
import { softwareEligible } from './problem-discovery';
import { evidenceDigest } from './evidence-digest';
import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { accepted, shortlist, scanMarkets, type Opportunity } from './market-scan';
import { sameIdea } from './idea-ranking';

export function libraryRow(r: Opportunity) {
  return {
    name: r.name,
    marketKey: r.key,
    description: r.description,
    research: r,
    workMode: r.mode,
    source: new URL(r.evidence[0]!.url).hostname,
    sourceUrl: r.evidence[0]!.url,
    requiredSkills: r.skills,
    category: r.sampled
      ? r.monthly
        ? ('SAAS' as const)
        : ('TOOL' as const)
      : r.product
        ? ('ECOMMERCE' as const)
        : r.key.includes('-topic-')
          ? ('CONTENT' as const)
          : ('SERVICE' as const),
    difficulty: 'INTERMEDIATE' as const,
    upfrontCost: r.startup ? ('UNDER_50' as const) : ('FREE' as const),
    timeToFirstDollar: 'TWO_TO_4_WEEKS' as const,
    successExamples: r.prices.map((p) => ({
      name: 'label' in p && typeof p.label === 'string' ? p.label : new URL(p.url).hostname,
      url: p.url,
      description:
        r.comparable + ' · ' + p.currency + ' ' + p.low + (p.high !== p.low ? '–' + p.high : ''),
    })),
  };
}

// Only the authenticated scheduler calls this writer. The CLI imports the scanner alone.
export async function refreshMarketLibrary(dryRun = false) {
  const existing = await prisma.ideaLibrary.findMany({ select: { marketKey: true } });
  const known = new Set(existing.flatMap((row) => (row.marketKey ? [row.marketKey] : [])));
  return applyScan(prisma, await scanMarkets(known), dryRun);
}

export async function applyScan(
  db: Prisma.TransactionClient,
  scan: Awaited<ReturnType<typeof scanMarkets>>,
  dryRun: boolean,
  publication?: Publication,
) {
  const existing = await db.ideaLibrary.findMany({
    select: { name: true, marketKey: true, sourceUrl: true },
  });
  const known = new Set(existing.flatMap((row) => (row.marketKey ? [row.marketKey] : [])));
  const { results, warnings, commercial, stats } = scan;
  const publishedNames: string[] = [];
  // Refresh existing rows separately so they do not consume the five discovery slots.
  const refresh = results.filter(accepted).filter((row) => known.has(row.key));
  const candidates = results.filter(
    (row) =>
      publication?.keys.includes(row.key) &&
      row.reason === '' &&
      softwareEligible(row, commercial.privateMarkets.discovery.qualified) &&
      !known.has(row.key) &&
      !existing.some(
        (item) => sameIdea(item.name, row.name) || item.sourceUrl === row.evidence[0]?.url,
      ),
  );
  const selected = shortlist(candidates);
  for (const row of dryRun ? [] : [...refresh, ...selected]) {
    const data = libraryRow(row);
    if (existing.some((item) => item.marketKey === row.key)) {
      await db.ideaLibrary.update({
        where: { marketKey: row.key },
        data: { research: row, successExamples: data.successExamples, sourceUrl: data.sourceUrl },
      });
      continue;
    }
    if (
      publishedNames.length >= 5 ||
      existing.some((item) => sameIdea(item.name, row.name) || item.sourceUrl === data.sourceUrl)
    )
      continue;
    const saved = await db.ideaLibrary.createMany({ data: [data], skipDuplicates: true });
    if (saved.count) {
      publishedNames.push(row.name);
      existing.push(data);
    }
  }
  const cuts = results.filter((r) => r.reason).map((r) => ({ name: r.name, reason: r.reason }));
  return {
    // A completed buyer review scan can legitimately produce zero candidates.
    // Preserve retries when neither the general scan nor buyer discovery worked.
    ok: results.length > 0 || commercial.privateMarkets.discovery.distinctAccounts > 0,
    surveyed: results.length,
    ...(dryRun
      ? {
          dryRun,
          selected: selected.map((r) => r.name),
          questions: stats.questions,
          purchaseAccounts: commercial.privateMarkets.discovery.distinctAccounts,
          softwareListings: commercial.privateMarkets.software.length,
          apple: commercial.privateMarkets.paidApps.reviews,
          qualified: commercial.privateMarkets.discovery.qualified.length,
          encoded: commercial.privateMarkets.discovery.semantic.encoded,
          catalogue: commercial.privateMarkets.productsFound,
          history: commercial.privateMarkets.history,
        }
      : {}),
    // Retain aggregate evidence and public links, never review text.
    ...(publication ? { opportunities: publication.tiers } : {}),
    evidence: evidenceDigest(commercial),
    paidReviews: commercial.feedback.filter((f) => f.paid).length,
    fixedBudgets: commercial.jobs.length,
    licenseQuestions: commercial.audit.support.length,
    relatedFederalAwards: commercial.audit.awards.length,
    potentialAuditBriefs: commercial.audit.requests.length,
    commercialLeads: commercial.gaps
      .filter((g) => g.products >= 2)
      .map(({ topic, score, paidMentions }) => ({ topic, score, paidMentions })),
    cut: cuts.length,
    cuts,
    published: publishedNames.length,
    publishedNames,
    warnings,
  };
}
