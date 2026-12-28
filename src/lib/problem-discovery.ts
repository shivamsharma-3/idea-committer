import { compatible, similarity, type Vectors } from "./task-similarity";
// The vocabulary comes from the current scan. Only evidence quality and
// sentence structure are fixed. No product names, task list or topic seeds.
const stop = new Set(
  "a an the this that it to for and or with in on from at as by of is was be my our your their i we me us they its more one most all really so very just some many have had has can could you are will do did not been am than there even other any using use bought purchased work works great good easy best tool app product software deal platform time help helps way get make much well like how what need able also support team customer service love now new far only would every out up into about few still over first highly recommend recommended looking forward anyone who definitely worth seeing experience overall five stars changer unnecessary complexity want deals appsumo owner between since does getting especially thanks much enough right would thank right before better being super yet seems every think excellent next months days years another just doing impressive everyone already after should someone another amazing awesome perfect purchase purchased lifetime tier price everything features value future simple those finally recommend found".split(
    " ",
  ),
);
function words(s: string) {
  return (
    s
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.filter((t) => t.length > 1 && !stop.has(t)) ?? []
  );
}
const stem = (t: string) => t.replace(/ies$/, "y").replace(/([^s])s$/, "$1");
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(?:my|our|the|a|an)\b/g, " ")
    .replace(/[-\s]+/g, " ")
    .trim()
    .split(" ")
    .map(stem)
    .join(" ");
const disqualify =
  /\b(?:refund\w*|chargeback|reimbursed|complimentary|free (?:license|trial|access|plan|copy|tier)|gifted|sponsored|incentivi[sz]ed)\b/i;

// Reorder only clauses that explicitly connect the problem to a decision.
// A purchase marker is checked independently by the marketplace adapter.
function buyerStatements(body: string, name: string) {
  const lines = body
    .replace(/’/g, "'")
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  const purchase =
    /^(?:so |which is why |that's why |that is why )?(?:i|we) (?:finally |then |ended up )?(?:bought|purchased|subscribed to|paid for|picked up|buying) (.+)$/i;
  const need =
    /^(?:i|we) (?:really |just |urgently )?(?:needed|wanted|was looking for a way|were looking for a way|had) to (.+)$/i;
  const rejected =
    /\b(?:no longer|didn't|did not|couldn't|not|never|instead|wish|would|might|if|might|other tool|another tool|alternative to|cancelled|canceled|free trial|avoid|failed to|hope to|should|couldn't)\b/i;
  const refers = (t: string) =>
    /^(?:it|this|this deal|the deal|this app|this product|this tool|the tool|the software|tier \d+)$/i.test(
      t,
    ) || t.toLowerCase() === name.toLowerCase();
  for (const [n, line] of lines.entries()) {
    if (rejected.test(line)) continue;
    const next = lines[n + 1] ?? "";
    const separate = need.exec(line);
    const bought = purchase.exec(next);
    if (
      separate &&
      bought &&
      /^(so |which is why |that's why |that is why )/i.test(next) &&
      refers(bought[1]!)
    )
      out.push("I purchased this to " + separate[1]);
    const prior = purchase.exec(line);
    const reason = next.match(
      /^(?:my|our|the) (?:main |primary |only )?(?:goal|reason|purpose|motivation) (?:was|is) (?:to |for )(.+)$/i,
    );
    if (prior && refers(prior[1]!) && reason && !rejected.test(next))
      out.push("I purchased this to " + reason[1]);
    const clauses = line.split(/,? (?:so|which is why|and that's why) /i);
    const motive = need.exec(clauses[0]!);
    const decision = purchase.exec(clauses[1] ?? "");
    if (motive && decision && refers(decision[1]!))
      out.push("I purchased this to " + motive[1]);
    const decisionFirst = line.match(
      /^(?:i|we) (?:chose|went with|invested in|signed up for|paid for|upgraded to|picked up|bought|purchased) (.+?) (?:primarily |mainly |specifically |just )?(?:because (?:i|we) (?:needed|wanted|had) to|to|so (?:that )?(?:i|we) could|for the purpose of|in order to|with the goal of) (.+)$/i,
    );
    if (decisionFirst && refers(decisionFirst[1]!))
      out.push("I purchased this to " + decisionFirst[2]);
    const sold = line.match(
      /^(.{5,70}?) (?:is|was) (?:the (?:main )?reason (?:i|we) (?:bought|purchased) (.+)|what (?:sold me on|made me buy) (.+))$/i,
    );
    if (sold && refers((sold[2] ?? sold[3])!))
      out.push(
        "I purchased this to " +
          sold[1]!.replace(/^(being able to|the ability to) /i, ""),
      );
    // General outcomes are exploratory, never upgraded into purchase motives.
    const use = line.match(
      /^(.{1,50}?) (?:has |really )?(?:helps?|helped|lets?|allows?|allowed|enables?|enabled) (?:me|us) (?:to )?(.+)$/i,
    );
    if (use && refers(use[1]!)) out.push("I use " + name + " to " + use[2]);
    const now = line.match(
      /^(?:with|thanks to|using) (.{1,45}?), (?:i|we) (?:can now|now|am able to|are able to) (.+)$/i,
    );
    if (now && refers(now[1]!)) out.push("I use " + name + " to " + now[2]);
    out.push(line);
  }
  return out;
}
export function buyerTask(body: string, name: string, offer: string) {
  if (disqualify.test(body)) return;
  const matches = [];
  for (const line of buyerStatements(body, name)) {
    if (
      /\b(?:not|never|except|cannot|can't|couldn't|instead|doesn't|didn't|would|wish|if|unable|without buying|haven't|might|for free)\b/i.test(
        line,
      )
    )
      continue;
    const m = line
      .trim()
      .replace(
        /^.*?,\s+(?=(?:I|we) (?:bought|purchased|paid for|use|used)\b)/i,
        "",
      )
      .replace(/\b(?:I|we)'m using\b/i, "I am using")
      .replace(/^we're using\b/i, "we are using")
      .replace(
        /^(?:the |my |our )?(?:main |primary |only )?reason (i|we) (bought|purchased) (.+?) (?:is|was) to /i,
        "$1 $2 $3 to ",
      )
      .replace(
        /^(i|we) (bought|purchased|paid for) (.+?) because (?:i|we) (?:needed|wanted|had) to /i,
        "$1 $2 $3 to ",
      )
      .replace(
        /^(i|we) (?:got|picked up) (this|it|this deal) (?:specifically |primarily |mainly )?to /i,
        "$1 bought $2 to ",
      )
      .replace(/\bI have been using\b/i, "I been using")
      .match(
        /^(?:i|we)(?:'ve| have)? (?:currently |regularly |originally |initially |mainly |specifically )?(bought|purchased|paid for|subscribed to|use|used|am using|are using|been using) (.{1,100}?) (?:specifically |primarily |mainly )?(so (?:that )?(?:i|we) could|in order to|to|as|for) (?![0-9]|the [0-9])(.+)$/i,
      );
    if (!m) continue;
    const purpose = /^(bought|purchased|paid|subscribed)/i.test(m[1]!);
    const target = m[2]!.toLowerCase();
    const named =
      target === name.toLowerCase() ||
      (target.length >= 5 && name.toLowerCase().startsWith(target + " "));
    const plan =
      /^(?:tier \d+|the (?:annual|monthly|lifetime|paid|pro) plan)(?: specifically for (?:the )?[\d,]+ [a-z]+(?:\/(?:month|day|year))?)?$/;
    if (
      !named &&
      !/^(?:it|this|this tool|this app|this software|this deal|this product|the app|the tool)$/.test(
        target,
      ) &&
      !(purpose && plan.test(target))
    )
      continue;
    const raw = m[4]!
      .split(
        /[,;:!?]|\s+(?:and|but|which|because|so that|then|for the (?:week|month|year))\b/i,
      )[0]!
      .trim();
    if (
      !/^[a-z -]{5,80}$/i.test(raw) ||
      raw.split(/\s+/).length > 10 ||
      /\b(?:minutes?|hours?|months?|weeks?|days?|years?|while|specific gap|my needs|good deal|great deal|all sorts|other reasons|everything|anything|business|purposes|projects|things|myself|example|testing|someone|named|contact|address|password|username|phone number)\b/i.test(
        raw,
      )
    )
      continue;
    const tokens = words(raw);
    if (
      tokens.length < 2 ||
      (!purpose &&
        !named &&
        !tokens.some((t) =>
          words(name + " " + offer)
            .map(stem)
            .includes(stem(t)),
        ))
    )
      continue;
    const task = raw
      .replace(
        /^(?:quickly |easily |automatically |efficiently |seamlessly |an? |the )+/i,
        "",
      )
      .replace(
        /\s+(?:quickly|easily|automatically|efficiently|seamlessly|in bulk|at scale)$/i,
        "",
      )
      .replace(/\b(?:my|our) /gi, "")
      .toLowerCase();
    if (words(task).length < 2) continue;
    matches.push({
      task: task[0]!.toUpperCase() + task.slice(1),
      kind: purpose ? "Purchase purpose" : "Reported use",
      limitation:
        /\b(?:limit|cap|quota)\b.{0,40}\b(?:reached|blocks?|stops?|prevents?|halts?)\b/i.test(
          body,
        )
          ? "Buyer reports hitting a usage limit"
          : null,
    });
  }
  return matches.find((m) => m.kind === "Purchase purpose") ?? matches[0];
}

type Source = { product: string; date: string; url: string };
type Signal = Source & {
  account: number;
  body: string;
  match: ReturnType<typeof buyerTask>;
};
function distinct(rows: Signal[]) {
  const ids = new Set<number>(),
    urls = new Set<string>(),
    copies = new Set<string>();
  return rows.filter((r) => {
    const signature = r.body
      .toLowerCase()
      .replace(/[^a-z]+/g, " ")
      .trim();
    const tokenSet = new Set(signature.split(" "));
    if (
      [...copies].some((copy) => {
        const prior = new Set(copy.split(" "));
        if (Math.min(prior.size, tokenSet.size) < 8) return false;
        const common = [...prior].filter((w) => tokenSet.has(w)).length;
        return common / new Set([...prior, ...tokenSet]).size >= 0.85;
      })
    )
      return false;
    if (ids.has(r.account) || urls.has(r.url) || copies.has(signature))
      return false;
    ids.add(r.account);
    urls.add(r.url);
    copies.add(signature);
    return true;
  });
}
export function discoverProblems(
  signals: Signal[],
  vectors: Vectors = new Map(),
) {
  const actionPairs = new Map<string, Set<number>>();
  const purchases = new Map<string, Signal[]>(),
    phrases = new Map<string, Signal[]>();
  for (const s of signals) {
    if (disqualify.test(s.body)) continue;
    if (s.match?.kind === "Purchase purpose") {
      const key = normalize(s.match.task);
      purchases.set(key, [...(purchases.get(key) ?? []), s]);
    }
    // Mine adjacent terms independently of the purpose filter. This exploratory
    // channel can suggest new topics, but can never promote them to paid demand.
    const found = new Set<string>();
    for (const sentence of s.body.split(/[.!?,;:\n@/]+/)) {
      const t = sentence.trim().toLowerCase().split(/\s+/);
      for (let i = 0; i < t.length - 1; i++) {
        const pair = t
          .slice(i, i + 2)
          .join(" ")
          .toLowerCase();
        if (
          !/^[a-z]{3,24} [a-z]{3,24}$/.test(pair) ||
          words(pair).length !== 2 ||
          s.product.toLowerCase().includes(pair) ||
          /neuro|github|password|email address|phone number|credit card|api key/.test(
            pair,
          )
        )
          continue;
        found.add(pair);
        // An infinitive or help construction suggests a shared action. It is
        // exploratory even when several purchasers describe the same action.
        if (
          /\b(?:to|help(?:s|ed)? (?:me|us))$/.test(t.slice(0, i).join(" ")) &&
          !/\b(?:not|never|can't|wish|avoid)\b/i.test(sentence)
        ) {
          const people = actionPairs.get(pair) ?? new Set<number>();
          people.add(s.account);
          actionPairs.set(pair, people);
        }
      }
    }
    for (const pair of found)
      phrases.set(pair, [...(phrases.get(pair) ?? []), s]);
  }
  const links = (rows: Signal[]) =>
    rows.map(({ product, date, url }) => ({ product, date, url }));
  const groups: Signal[][] = [];
  for (const [, rows] of [...purchases].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const group = groups.find((g) =>
      g.every((x) =>
        rows.every((y) => compatible(x.match!.task, y.match!.task, vectors)),
      ),
    );
    if (group) group.push(...rows);
    else groups.push([...rows]);
  }
  const pairs = [];
  const matches = signals.filter((s) => s.match);
  for (const [i, a] of matches.entries())
    for (const b of matches.slice(i + 1)) {
      if (
        a.account === b.account ||
        !a.match ||
        !b.match ||
        a.match.task === b.match.task
      )
        continue;
      const score = similarity(a.match.task, b.match.task, vectors);
      if (score >= 0.55 && distinct([a, b]).length === 2)
        pairs.push({
          score: Number(score.toFixed(3)),
          tasks: [a.match.task, b.match.task],
          kinds: [a.match.kind, b.match.kind],
          sources: links([a, b]),
        });
    }
  const ranked = groups
    .map((rows) => {
      const unique = distinct(rows);
      return {
        task: unique[0]!.match!.task,
        variants: [...new Set(unique.map((r) => r.match!.task))],
        accounts: unique.length,
        products: new Set(unique.map((r) => r.product)).size,
        sources: links(unique),
      };
    })
    .sort((a, b) => b.accounts - a.accounts || b.products - a.products);
  // A repeated job across markets is worth inspecting, but stripping audience
  // qualifiers cannot prove demand in either individual niche.
  const jobs = new Map<string, Signal[]>();
  for (const row of [...purchases.values()].flat()) {
    const task = row.match!.task.toLowerCase();
    const head = task.split(/\s+(?:for|of|within|among)\s+/)[0]!;
    const parts = head.split(/\s+/);
    if (head === task || parts.length < 3 || parts.length > 4 ||
        /\b(?:not|never|without|except|from|to|into|out|and|or)\b/.test(head)) continue;
    const key = [parts[0], ...parts.slice(-2)].join(' ');
    jobs.set(key, [...(jobs.get(key) ?? []), row]);
  }
  const sharedJobs = [...jobs.entries()].flatMap(([job, rows]) => {
    const unique = distinct(rows);
    if (unique.length < 2 || !unique.some(r => r.match!.task.toLowerCase().startsWith(job + ' ')) ||
        new Set(unique.map(r => normalize(r.match!.task))).size < 2) return [];
    return [{ job, accounts: unique.length, sources: links(unique),
      variants: unique.map(r => r.match!.task) }];
  });
  const leads = [...phrases]
    .map(([phrase, rows]) => {
      const unique = distinct(rows);
      const actors = unique.filter((r) =>
        actionPairs.get(phrase)?.has(r.account),
      );
      return {
        phrase,
        accounts: unique.length,
        actionMentions: actors.length,
        sources: links(actors.length >= 2 ? actors : unique).slice(0, 5),
      };
    })
    .filter((x) => x.accounts >= 2)
    .sort(
      (a, b) =>
        b.actionMentions - a.actionMentions ||
        b.accounts - a.accounts ||
        a.phrase.localeCompare(b.phrase),
    )
    .slice(0, 20);
  return {
    semantic: {
      encoded: vectors.size,
      pairs: pairs.sort((a, b) => b.score - a.score).slice(0, 15),
    },
    distinctAccounts: new Set(signals.map((r) => r.account)).size,
    sharedJobs,
    qualified: ranked.filter((x) => x.accounts >= 2),
    singletons: ranked.filter((x) => x.accounts === 1),
    leads,
  };
}
export type BuyerSignal = Signal;

// Public question clusters can inspire software research. Require an exact
// independently supported task before a new software idea can be published.
export function softwareEligible(
  row: { sampled?: boolean; mode?: string; name: string; buyerTask?: string },
  qualified: ReturnType<typeof discoverProblems>["qualified"],
) {
  return (
    row.sampled === true &&
    row.mode === "remote" &&
    qualified.some(
      (q) =>
        q.accounts >= 2 &&
        q.variants.some(
          (t) => normalize(t) === normalize(row.buyerTask ?? row.name),
        ),
    )
  );
}
