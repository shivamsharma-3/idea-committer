import { chromeResults, commercialScan } from "./commercial-research";
// Read public question feeds in chronological order. No product names,
// candidate markets or query strings seed this path.
export type Question = {
  title: string;
  link: string;
  site: string;
  tags: string[];
  creation_date: number;
  owner: { user_id: number };
  closed_date?: number;
};
const feeds: Record<string, number> = {
  softwarerecs: 3,
  webapps: 3,
  superuser: 4,
  apple: 3,
  graphicdesign: 2,
  video: 2,
};
const intents = [
  [
    "recognition",
    "recognize|recognise|recognition|ocr|identify|identification|detect|detection",
  ],
  [
    "transcription",
    "transcribe|transcription|subtitle|subtitles|captions|captioning",
  ],
  ["extraction", "extract|extracting|extraction|parse|parsing"],
  [
    "organization",
    "organize|organizing|organise|organizer|sort|sorting|classify|categorize|categorise|grouping",
  ],
  ["translation", "translate|translating|translation|translator"],
  ["search", "search|searching|finder|find|locate|lookup"],
  ["filtering", "filter|filters|filtering|exclude|hide|block|blocking|blocker"],
  ["monitoring", "monitoring|tracking|tracker|notify|alerts"],
  [
    "sync",
    "sync|synchronization|synchronize|synchronise|syncing|backup|backups",
  ],
  ["conversion", "convert|converting|converter|conversion|converting"],
  ["export", "export|exporting|exports|save|saving"],
  ["merge", "combine|merge|merging|join|combine|combining"],
  ["capture", "capture|recording|record|recorder|screenshot|screenshots"],
  ["compression", "compress|compression|resize|resizing|reduce"],
  ["cleanup", "remove|removing|cleanup|clean|delete|deleting|deduplicate"],
  [
    "automation",
    "auto|automatic|automate|automation|automatically|bulk|batch|schedule|scheduled",
  ],
] as const;
type Intent = (typeof intents)[number][0];
const rules = intents.map(([name, pattern]) => ({
  name,
  re: new RegExp("\\b(" + pattern + ")\\b", "i"),
}));
const filler = new Set(
  "ios extension extensions primary via function range allow name number date fix center meet desktop ffmpeg mac maco being issue portable fix account window notification caption result firefox chrome power currently doesnt doesn unable too safe based stuff new best problem os driveable first yes desktop being work online browser engine google apple youtube microsoft and any about above after all also another are before best between but can cannot change changing does down each error every file files first for from free get getting have how into instead its just like more most multiple need new not off one only open other out over same set setting should show some specific still than that the their them there these this through time too two unable usage use used user users using want way what when where which while why will with without would you your application applications app apps tool tools software program library system server source desktop windows linux macos android ubuntu microsoft apple google laptop version working works different possible option available recommended alternative data make making command line help support service add create creating trying any automatically manager management gratis web based format mode custom type issue problem page site website webpage browser online local default run running automatically feature client without part settings command access".split(
    " ",
  ),
);
const browser =
  /\b(browser|firefox|chrome|chromium|safari|browser-extension|web-browser|webapps|vivaldi|brave)\b/i;
const exclude =
  /\b(hack|hacking|exploit|bypass|crack|captcha|credentials?|passwords?|malware|phishing|attack|decryption|decrypt|ransomware|vulnerability|antivirus|spyware|github|neuro\w*|piracy|torrent|drm|keylogger|porn|weapons?|surveillance|unlock|scraping)\b/i;
const clean = (s: string) =>
  s
    .replace(/&(?:quot|amp|gt|lt|#\d+);/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .toLowerCase();
const words = (s: string) => [
  ...new Set(
    clean(s)
      .match(/[a-z]{3,}/g)
      ?.map((w) =>
        w.length > 4 && !/(ss|is|us)$/.test(w) ? w.replace(/s$/, "") : w,
      ),
  ),
];
const kinds = [
  "Micro-SaaS",
  "AI automation",
  "Browser extension",
  "Niche software",
] as const;
type Kind = (typeof kinds)[number];
export type Cluster = {
  kind: Kind;
  object: string;
  intent: Intent;
  posts: Question[];
  authors: number;
  sites: number;
  recent: number;
};
export function mineQuestions(rows: Question[], now: number) {
  const groups = new Map<string, Question[]>();
  const seen = new Set<string>();
  for (const p of rows) {
    if (
      !p.owner?.user_id ||
      p.closed_date ||
      seen.has(p.link) ||
      p.creation_date > now ||
      p.creation_date < now - 730 * 86400
    )
      continue;
    if (
      p.site === "askhn"
        ? !/^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/.test(p.link)
        : !Object.hasOwn(feeds, p.site) ||
          !p.link.startsWith(
            "https://" +
              (p.site === "superuser"
                ? "superuser.com"
                : p.site + ".stackexchange.com") +
              "/questions/",
          )
    )
      continue;
    seen.add(p.link);
    const title = clean(p.title).replace(
        /\b(apple watch|activity monitor|power automate application times out)\b/g,
        " ",
      ),
      tags = p.tags.join(" ");
    if (
      exclude.test(title + " " + tags) ||
      /without (having to )?(schedule|install)|find out what|remove an individual|where can i find|delete a custom|apple watch/.test(
        title,
      ) ||
      /watermark removal|watch later|hidden\/unavailable/.test(title)
    )
      continue;
    const actions = rules.filter((r) => r.re.test(title));
    const topics = words(title).filter(
      (w) => !filler.has(w) && !rules.some((r) => r.re.test(w)),
    );
    for (const action of actions) {
      for (const topic of topics) {
        const tokens = title.split(/[^a-z0-9]+/).filter(Boolean);
        // Avoid connecting an action in one clause to an unrelated noun in another.
        if (
          !p.tags.includes(topic) &&
          !tokens.some(
            (t, i) =>
              action.re.test(t) &&
              tokens
                .slice(Math.max(0, i - 6), i + 7)
                .some((word) => word === topic || word === topic + "s"),
          )
        )
          continue;
        const key = action.name + " " + topic;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(p);
      }
    }
  }
  const clusters: Cluster[] = [];
  for (const [key, posts] of groups) {
    const [intent, object] = key.split(" ") as [Intent, string];
    const authors = new Set(posts.map((p) => p.site + ":" + p.owner.user_id))
      .size;

    const recent = posts.filter(
      (p) => p.creation_date >= now - 365 * 86400,
    ).length;
    if (authors < 2 || !recent) continue;
    const webPosts = posts.filter((p) =>
      browser.test([p.site, p.title, ...p.tags].join(" ")),
    );
    const web = webPosts.length;
    const kind: Kind =
      web >= 2 &&
      web >= posts.length / 2 &&
      ["filtering", "search", "capture", "export", "cleanup"].includes(intent)
        ? "Browser extension"
        : [
              "recognition",
              "transcription",
              "extraction",
              "organization",
              "translation",
            ].includes(intent)
          ? "AI automation"
          : ["monitoring", "sync", "automation"].includes(intent)
            ? "Micro-SaaS"
            : "Niche software";
    const matches = kind === "Browser extension" ? webPosts : posts;
    const people = new Set(matches.map((p) => p.site + ":" + p.owner.user_id))
      .size;
    const fresh = matches.filter(
      (p) => p.creation_date >= now - 365 * 86400,
    ).length;
    if (people >= 2 && fresh)
      clusters.push({
        kind,
        intent,
        object,
        posts: matches,
        authors: people,
        sites: new Set(matches.map((p) => p.site)).size,
        recent: fresh,
      });
  }
  const quality = (x: Cluster) =>
    3 * Number(x.authors >= 3) +
    Number(
      x.posts.every((p) => p.tags.some((t) => t.split("-").includes(x.object))),
    ) +
    2 *
      Number(
        x.posts.some((p) =>
          p.tags.some((t) => t.split("-").includes(x.object)),
        ),
      ) +
    Number(x.intent !== "cleanup") +
    Number(x.posts.some((p) => p.tags.some((t) => t.includes("extension")))) +
    Number(
      x.posts.some((p) =>
        p.title.toLowerCase().includes(x.object + " " + x.intent),
      ),
    ) +
    Number(x.posts.some((p) => p.site === "softwarerecs")) +
    Math.min(6, x.authors) +
    x.sites +
    Math.min(3, x.recent) +
    x.posts.filter((p) => p.tags.some((t) => t.split("-").includes(x.object)))
      .length /
      Math.max(1, x.posts.length);
  return clusters.sort(
    (a, b) => quality(b) - quality(a) || a.object.localeCompare(b.object),
  );
}

type Read = (url: string) => Promise<string>;
export async function questions(read: Read, now: number, warnings: string[]) {
  const posts: Question[] = [];
  // Independent public feed. Keep author IDs ephemeral and separate from purchase evidence.
  const authors = new Map<string, number>();
  const ids = new Set<string>();
  for (let page = 0; page < 5; page++) {
    try {
      const data = JSON.parse(
        await read(
          "https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&hitsPerPage=100&page=" +
            page,
        ),
      );
      if (!Array.isArray(data.hits)) throw Error("invalid feed");
      for (const hit of data.hits) {
        const id = hit?.objectID;
        if (
          !/^\d+$/.test(id) ||
          ids.has(id) ||
          !hit.author ||
          hit.author === "[deleted]" ||
          !Number.isSafeInteger(hit.created_at_i) ||
          hit.created_at_i > now ||
          hit.created_at_i < now - 730 * 86400 ||
          typeof hit.title !== "string" ||
          !/^Ask HN: /i.test(hit.title) ||
          /neuro|github/i.test(hit.title)
        )
          continue;
        ids.add(id);
        if (!authors.has(hit.author)) authors.set(hit.author, authors.size + 1);
        posts.push({
          site: "askhn",
          title: hit.title.slice(8),
          link: "https://news.ycombinator.com/item?id=" + id,
          creation_date: hit.created_at_i,
          tags: [],
          owner: { user_id: authors.get(hit.author)! },
        });
      }
      if (data.hits.length < 100 || page + 1 >= data.nbPages) break;
    } catch {
      warnings.push("Incomplete Ask HN feed");
      break;
    }
  }
  for (const [site, pages] of Object.entries(feeds)) {
    for (let page = 1; page <= pages; page++) {
      try {
        const params = new URLSearchParams({
          site,
          sort: "creation",
          pagesize: "100",
          page: String(page),
          fromdate: String(now - 730 * 86400),
        });
        const data = JSON.parse(
          await read("https://api.stackexchange.com/2.3/questions?" + params),
        );
        const pause = data.backoff || data.quota_remaining < 15;
        if (!pause && !Array.isArray(data.items)) throw Error("invalid feed");
        for (const p of data.items ?? []) {
          if (p.owner?.user_id && !p.closed_date)
            posts.push({
              site,
              title: p.title,
              tags: p.tags,
              creation_date: p.creation_date,
              link: p.link,
              owner: { user_id: p.owner.user_id },
            });
        }
        if (pause) {
          warnings.push(
            data.backoff
              ? "Stack Exchange backoff requested"
              : "Stack Exchange quota low",
          );
          return { posts, paused: true };
        }
        if (!data.has_more) break;
      } catch (error) {
        warnings.push("Incomplete feed: " + site);
        if (error instanceof Error && /^(403|429)$/.test(error.message))
          return { posts, paused: true };
        break;
      }
    }
  }
  return { posts, paused: false };
}

const plays: Record<Intent, string> = {
  recognition:
    "Rank uncertain results by confidence and show the source beside each one. Export only after human review.",
  transcription:
    "Make an editable, timestamped transcript with uncertain segments flagged for review. Export corrected captions.",
  extraction:
    "Turn a sample into a structured table. Highlight each value in the source for approval.",
  organization:
    "Suggest groups, explain ambiguous assignments and let the user approve the final grouping.",
  translation:
    "Show original and draft side by side, flag inconsistent terminology and export approved changes.",
  search:
    "Highlight matches, save a reusable query and jump between matching passages.",
  filtering:
    "Preview matching items before applying a reusable filter. Let the user undo it in one click.",
  monitoring:
    "Compare successive snapshots and send a digest of meaningful changes.",
  sync: "Compare file counts and timestamps to catch missing or stale copies. Keep files local and never overwrite originals.",
  conversion:
    "Preview the output and flag incompatible settings before running the full conversion.",
  export:
    "Preview a batch, choose the output fields and save an export preset.",
  merge:
    "Show conflicts side by side and export a combined copy without modifying the originals.",
  capture:
    "Record just a selected area, with a visible microphone indicator and a private preview. Save locally and let the user discard or export.",
  compression: "Compare quality and size before exporting a smaller copy.",
  cleanup:
    "Show a read-only inventory with sizes and likely duplicates. Do not delete anything.",
  automation:
    "Run a saved sequence on a sample batch, show exceptions and let the operator retry only failed items.",
};
// Compare buyer statements to the job, excluding the UI format and audience suffix.
const taskVerb: Record<Intent, string> = {
  recognition: "recognize",
  transcription: "transcribe",
  extraction: "extract",
  organization: "organize",
  translation: "translate",
  search: "find",
  filtering: "filter",
  monitoring: "monitor",
  sync: "sync",
  conversion: "convert",
  export: "export",
  merge: "merge",
  capture: "capture",
  compression: "compress",
  cleanup: "clean",
  automation: "automate",
};
export function softwareOffer(c: Cluster) {
  const { kind, object, intent } = c;
  const monthly = kind === "Micro-SaaS";
  const ai = kind === "AI automation",
    browserTool = kind === "Browser extension";
  const subject =
    object.length <= 3
      ? object.toUpperCase()
      : object[0]!.toUpperCase() + object.slice(1);
  const pitch =
    (browserTool
      ? "Work only on the tab a user chooses. "
      : ai
        ? "Generate a draft from user-provided input. "
        : monthly
          ? "Compare weekly reports in a shared workspace. Alert the team when a check fails twice. "
          : "Build a local desktop utility. ") + plays[intent];
  return {
    site: "software",
    buyerTask: taskVerb[intent] + " " + object,
    terms: [object + "-" + intent],
    relevant: /./,
    format: kind,
    mode: "remote" as const,
    monthly,
    buyer: monthly
      ? "small teams"
      : browserTool
        ? "browser users"
        : ai
          ? "reviewers"
          : "desktop users",
    service:
      subject +
      " " +
      intent +
      {
        "Micro-SaaS": " monitor",
        "AI automation": " review queue",
        "Browser extension": " preview",
        "Niche software": " utility",
      }[kind],
    skills: ai ? ["coding", "data"] : ["coding", "design"],
    pitch,
    equipment: browserTool
      ? "Start with a local demo and optional tab access. No background browsing history."
      : ai
        ? "Validate with synthetic samples before using a local model. Measure correction time against manual work."
        : monthly
          ? "Test a paid month at the one-time app benchmark. Simulate two runs and ask for a renewal before hosting. Pricing is unverified."
          : "Test with copies on one operating system before supporting more.",
    channels: [
      "a " + object + " workflow forum",
      "a moderated " + object + " user group",
    ] as [string, string],
    startup: 0,
    variable: 0,
    minutes: 90,
    prices: [],
    proxy: true,
    benchmark: "Adjacent paid Mac apps (one-time list prices)",
    factor: 1,
  };
}

type Listing = {
  userRatingCount?: number;
  trackName: string;
  trackViewUrl: string;
  currency: string;
  price: number;
  artistId: number;
  description?: string;
};
export function comparables(c: Cluster, listings: Listing[]) {
  const sellers = new Set<number>();
  const found = [];
  const action = rules.find((r) => r.name === c.intent)!.re;
  for (const app of listings) {
    if (
      !app.artistId ||
      sellers.has(app.artistId) ||
      app.currency !== "USD" ||
      !Number.isFinite(app.price) ||
      app.price <= 0 ||
      !/^https:\/\/apps\.apple\.com\/us\/app\//.test(app.trackViewUrl) ||
      !app.trackName
    )
      continue;
    const title = app.trackName.toLowerCase();
    const short =
      title + " " + (app.description ?? "").slice(0, 400).toLowerCase();
    if (
      c.kind === "Browser extension" &&
      !/safari|browser extension/.test(short)
    )
      continue;
    if (
      !words(short).includes(c.object) ||
      !action.test(short) ||
      !(words(title).includes(c.object) || action.test(title)) ||
      exclude.test(title)
    )
      continue;
    sellers.add(app.artistId);
    found.push({
      url: app.trackViewUrl,
      low: app.price,
      high: app.price,
      currency: "USD",
      label: app.trackName,
    });
    if (found.length === 3) break;
  }
  found.sort((a, b) => a.low - b.low);
  if (found.length === 3) found.unshift(found.splice(1, 1)[0]!);
  return found;
}

// The broad discovery vocabulary is too permissive for corroboration.
function corroborates(c: Cluster, text: string) {
  const specific: Partial<Record<Intent, RegExp>> = {
    recognition: /\b(ocr|recognition|recognize|recognise)\b/i,
    export: /\bexport(s|ing|ed)?\b/i,
    search: /\b(search(es|ing)?|finder|lookup)\b/i,
    filtering: /\bfilter(s|ing|ed)?\b/i,
    capture: /\b(screenshots?|capture|recording|recorder)\b/i,
  };
  const re = specific[c.intent] ?? rules.find((r) => r.name === c.intent)!.re;
  const tokens = clean(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return tokens.some(
    (w, i) =>
      re.test(w) &&
      tokens
        .slice(Math.max(0, i - 6), i + 7)
        .some((t) => t === c.object || t === c.object + "s"),
  );
}
type Rival = {
  label: string;
  url: string;
  publisher: string;
  channel: string;
  ratings: number;
  dailyUsers: number;
  price: number;
};
export function appleRivals(
  c: Cluster,
  apps: Listing[],
  channel: string,
): Rival[] {
  return apps.flatMap((app) => {
    // Include free competitors without treating them as paid benchmarks.
    if (
      !corroborates(
        c,
        app.trackName + " " + (app.description ?? "").slice(0, 400),
      ) ||
      !Number.isFinite(app.price) ||
      app.price < 0 ||
      !comparables(c, [{ ...app, price: 1 }]).length
    )
      return [];
    return [
      {
        label: app.trackName,
        url: app.trackViewUrl,
        publisher: "apple:" + app.artistId,
        channel,
        ratings: Number(app.userRatingCount) || 0,
        dailyUsers: 0,
        price: app.price,
      },
    ];
  });
}
type Addon = {
  name?: Record<string, string>;
  summary?: Record<string, string>;
  url: string;
  authors?: { id: number }[];
  average_daily_users: number;
};
export function firefoxRivals(c: Cluster, apps: Addon[]): Rival[] {
  const action = rules.find((r) => r.name === c.intent)!.re;
  return apps.flatMap((app) => {
    const label = app.name?.["en-US"] || app.name?.["en-GB"] || "";
    const text = label + " " + (app.summary?.["en-US"] || "");
    if (
      !app.authors?.[0]?.id ||
      !/^https:\/\/addons\.mozilla\.org\/[\w-]+\/firefox\/addon\//.test(
        app.url,
      ) ||
      !label ||
      exclude.test(text) ||
      !words(text).includes(c.object) ||
      !corroborates(c, text) ||
      !(words(label).includes(c.object) || action.test(label))
    )
      return [];
    return [
      {
        label,
        url: app.url,
        publisher: "mozilla:" + app.authors[0].id,
        channel: "Firefox",
        ratings: 0,
        dailyUsers: Number(app.average_daily_users) || 0,
        price: 0,
      },
    ];
  });
}
type Ask = {
  title: string;
  objectID: string;
  created_at_i: number;
  author: string;
};
export function askMatches(c: Cluster, hits: Ask[], now: number) {
  const seen = new Set<string>();
  return hits.flatMap((h) => {
    if (
      !h.author ||
      seen.has(h.author) ||
      !h.title ||
      !/^Ask HN:/i.test(h.title) ||
      !words(h.title).includes(c.object) ||
      !corroborates(c, h.title) ||
      /\b(mrr|arr|grow|promote|launched|selling|acquire customers|marketing)\b/i.test(
        h.title,
      ) ||
      exclude.test(h.title) ||
      !/^\d+$/.test(h.objectID) ||
      !(h.created_at_i >= now - 730 * 86400 && h.created_at_i <= now)
    )
      return [];
    seen.add(h.author);
    return [
      {
        title: h.title,
        url: "https://news.ycombinator.com/item?id=" + h.objectID,
        date: new Date(h.created_at_i * 1000).toISOString().slice(0, 10),
      },
    ];
  });
}
export function assess(
  c: Cluster,
  matches: Rival[],
  asks: ReturnType<typeof askMatches>,
  coverage: string[],
) {
  const rivals = [...new Map(matches.map((r) => [r.url, r])).values()];
  const sellers = new Set(rivals.map((r) => r.publisher)).size;
  const active = rivals.filter((r) => r.ratings > 0 || r.dailyUsers > 0);
  const strongestRatings = Math.max(0, ...rivals.map((r) => r.ratings));
  const strongestDaily = Math.max(0, ...rivals.map((r) => r.dailyUsers));
  const saturation =
    sellers >= 8
      ? "High"
      : sellers >= 3
        ? "Moderate"
        : coverage.length < 2 || !sellers
          ? "Unknown"
          : "Few observed";
  const sites = [...new Set(c.posts.map((p) => p.site))];
  const channels = [...new Set(active.map((r) => r.channel))];
  const ratedPaid = rivals.filter((r) => r.price > 0 && r.ratings > 0).length;
  const concentrated = strongestDaily >= 10000 || strongestRatings >= 1000;
  const friction = Number(
    c.kind === "Browser extension" || c.kind === "Micro-SaaS",
  );
  const reach = Math.max(
    2,
    Math.min(
      8,
      4 +
        Number(sites.length > 1) +
        Number(asks.length > 0) +
        Number(channels.length > 0) -
        Number(concentrated) -
        Number(sellers >= 8) -
        Number(sellers >= 20) -
        friction,
    ),
  );
  const demand = Math.min(
    9,
    3 +
      Number(c.authors >= 3) +
      Number(c.recent >= 2) +
      Number(ratedPaid > 0) +
      Number(asks.length > 0) +
      Number(active.length > 0) +
      Number(strongestRatings >= 10 || strongestDaily >= 100) +
      Number(sites.length > 1),
  );
  const acquisition =
    reach <= 4 ? "Hard" : reach <= 6 ? "Moderate" : "More accessible";
  const caution = !active.length
    ? "No observable adoption of matching alternatives"
    : c.authors + asks.length < 3
      ? "Fewer than three question authors across sources"
      : saturation === "High" && !asks.length && c.authors < 5
        ? "Crowded sample with limited independent requests"
        : "";
  return {
    ratedPaid,
    asks,
    rivals,
    sellers,
    sites,
    coverage,
    channels,
    strongestRatings,
    strongestDaily,
    saturation,
    acquisition,
    reach,
    demand,
    caution,
    concentrated,
  };
}
// Product pages contain recommendations too. Only accept counts tied to this product.
export function productRatings(url: string, html: string) {
  const id = url.match(/\/id(\d+)$/)?.[1];
  if (!id) return 0;
  const match = html.match(
    new RegExp(
      '"' +
        id +
        '","ratingAverage":[0-9.]+,"totalNumberOfRatings":(\\d+),"context":"productPage"',
    ),
  );
  return Number(match?.[1]) || 0;
}
export type Research = ReturnType<typeof assess> & {
  commercial?: {
    score: number;
    confidence: string;
    budgets: Awaited<ReturnType<typeof commercialScan>>["jobs"];
    chrome: ReturnType<typeof chromeResults>;
  };
};
export async function discoverSoftware(
  read: Read,
  now: number,
  known: ReadonlySet<string>,
  snapshot?: Question[],
) {
  const warnings: string[] = [];
  const commercialJob = commercialScan(read, now);
  const { posts, paused } = snapshot
    ? { posts: snapshot, paused: false }
    : await questions(read, now, warnings);
  const clusters = mineQuestions(posts, now);
  const results = [];
  const seen = new Set<string>();
  // Allow extra browser lookups because native-only listings are excluded. Derive every lookup from a repeated title pair.
  for (const kind of kinds) {
    const eligible = clusters
      .filter((c) => c.kind === kind)
      .sort(
        (a, b) =>
          Number(known.has("software-" + a.object + "-" + a.intent)) -
          Number(known.has("software-" + b.object + "-" + b.intent)),
      );
    let count = 0;
    for (const c of eligible) {
      if (seen.has(kind + c.object)) continue;
      seen.add(kind + c.object);
      const term =
        c.object +
        " " +
        c.intent +
        (kind === "Browser extension" ? " safari" : "");

      const coverage: string[] = [];
      async function query<T, U>(
        channel: string,
        url: string,
        extract: (data: U) => T[],
      ): Promise<T[]> {
        try {
          const data = JSON.parse(await read(url));
          if (!Array.isArray(channel === "Ask HN" ? data.hits : data.results))
            throw Error("Incomplete response");
          const result = extract(data);
          coverage.push(channel);
          return result;
        } catch {
          warnings.push(channel + " unavailable for " + term);
          return [];
        }
      }
      const browserTool = kind === "Browser extension";
      const [mac, other, asks, chrome] = await Promise.all([
        query(
          "Mac",
          "https://itunes.apple.com/search?" +
            new URLSearchParams({
              term,
              entity: "macSoftware",
              country: "us",
              limit: "40",
            }),
          (d: { results: Listing[] }) => d.results,
        ),
        browserTool
          ? query(
              "Firefox",
              "https://addons.mozilla.org/api/v5/addons/search/?" +
                new URLSearchParams({
                  type: "extension",
                  q: c.object,
                  page_size: "50",
                }),
              (d: { results: Addon[] }) => firefoxRivals(c, d.results),
            )
          : query(
              "iOS",
              "https://itunes.apple.com/search?" +
                new URLSearchParams({
                  term,
                  entity: "software",
                  country: "us",
                  limit: "30",
                }),
              (d: { results: Listing[] }) => appleRivals(c, d.results, "iOS"),
            ),
        query(
          "Ask HN",
          "https://hn.algolia.com/api/v1/search_by_date?" +
            new URLSearchParams({
              tags: "ask_hn",
              query: c.object,
              restrictSearchableAttributes: "title",
              hitsPerPage: "100",
            }),
          (d: { hits: Ask[] }) => askMatches(c, d.hits, now),
        ),
        browserTool
          ? read(
              "https://chromewebstore.google.com/search/" +
                encodeURIComponent(
                  c.object +
                    " " +
                    (c.intent === "filtering" ? "filter" : c.intent),
                ) +
                "?hl=en",
            )
              .then((html) => {
                const items = chromeResults(html);
                if (!items.length)
                  warnings.push("No readable Chrome listings for " + term);
                return [
                  ...new Map(
                    items
                      .filter((x) => corroborates(c, x.label))
                      .map((x) => [x.url, x]),
                  ).values(),
                ];
              })
              .catch(() => {
                warnings.push("Chrome unavailable for " + term);
                return [];
              })
          : [],
      ]);
      const prices = comparables(
        c,
        mac.filter((a) =>
          corroborates(
            c,
            a.trackName + " " + (a.description ?? "").slice(0, 400),
          ),
        ),
      );
      await Promise.all(
        prices.map(async (price) => {
          const app = mac.find((a) => a.trackViewUrl === price.url);
          const url = price.url.split("?")[0]!;
          if (
            !app ||
            app.userRatingCount ||
            !/^https:\/\/apps\.apple\.com\/us\/app\/[\w%-]+\/id\d+$/.test(url)
          )
            return;
          try {
            app.userRatingCount = productRatings(
              url,
              await read(url + (price.url.includes("mt=12") ? "?mt=12" : "")),
            );
          } catch {
            warnings.push("Rating details unavailable for " + price.label);
          }
        }),
      );
      const research: Research = assess(
        c,
        [...appleRivals(c, mac, "Mac"), ...other],
        asks,
        coverage.filter((x) => x !== "Ask HN").sort(),
      );
      const budgets = (await commercialJob).jobs.filter((j) =>
        corroborates(c, j.title),
      );
      // An active brief is a budget signal only. Never turn adjacent ratings into purchases.
      const score = Math.min(
        60,
        Math.min(3, budgets.length) * 12 +
          Math.min(2, research.ratedPaid) * 8 +
          Math.min(2, prices.length) * 4,
      );
      research.commercial = {
        score,
        confidence: budgets.length
          ? "Posted budgets only"
          : research.ratedPaid
            ? "Rated paid alternatives"
            : "No direct spending evidence",
        budgets,
        chrome,
      };
      if (chrome.length >= 8) {
        research.saturation = "High";
        research.reach = Math.max(2, research.reach - 1);
        research.acquisition = research.reach <= 4 ? "Hard" : "Moderate";
      }
      if (!research.caution && score < 30)
        research.caution = "Limited commercial evidence";
      results.push({
        offer: softwareOffer(c),
        posts: c.posts,
        prices,
        term,
        research,
      });
      if (++count === (kind === "Browser extension" ? 5 : 3)) break;
    }
  }
  const commercial = await commercialJob;
  return {
    results,
    commercial,
    warnings: [...warnings, ...commercial.warnings],
    paused,
    stats: {
      questions: posts.length,
      clusters: clusters.length,
      lookups: results.length,
    },
  };
}
