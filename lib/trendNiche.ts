// Discover's Trending for one brand (P28, Noah 2026-12-02): only Reels in the brand's own niche, early ones first.
// Replaces lib/trendFit.ts (2026-11-24: viral Reels from any industry, ranked by how well they'd adapt).
//   1. Candidates: recent Reels SOCIA has read, from the brand's own niche accounts (tracked competitors and its
//      checked suggestions) or naming one of the niche's words (a list written once per business profile).
//      Pool Reels that name none are never judged and never shown.
//   2. Niche, mandatory: one fast, text-only model call says for each candidate whether it belongs to this niche,
//      why, and how the business could adapt it. Kept on the brand row per business profile. A Reel without a
//      "yes" never shows, however many views it has (fails closed).
//   3. Lifecycle: lib/trendMomentum.ts, counted from Instagram's numbers. No status, no place.
// Fewer Reels rather than unrelated ones. Pure and browser-safe.

import type { FeedReel } from "./discoverFeed";
import { reelKey } from "./discoverStyle";
import { MIN_VIEWS, WINDOW_DAYS, byLifecycle, patternsOf, trendRead, type Observation, type TrendStatus } from "./trendMomentum";
import { formatKey, formatLines, type Watch, type WatchView } from "./trendWatch";
import { QUOTED_DATA_RULE, accountOf as accountRef, quoted } from "./quotedData";

/** The store's shape version: older stores (adaptability scores) are dropped and every Reel judged again. */
export const NICHE_VERSION = 2;
/** Reels judged per call. */
export const NICHE_PER_CALL = 36;
/** A judgment is kept this long. */
export const NICHE_TTL_DAYS = 21;
/** Judgments kept per brand. */
export const NICHE_KEPT = 400;
/** The niche's word list is written again after this long. */
export const TERMS_TTL_DAYS = 30;
/** Reels from one account in Trending. */
export const PER_ACCOUNT = 2;
/** Saturated and Declining Reels shown at most (early ones are the point), one per saturated hook or topic. */
export const LATE_MAX = 3;

export type NicheJudgment = { niche: boolean; why: string; adapt: string; at: string };
export type TrendNicheStore = { v: number; profile: string; terms: string[]; termsAt: string | null; reels: Record<string, NicheJudgment> };

/** What a Trending card shows beyond the Reel: counted lines, and SOCIA's read of the caption (labelled as such). */
export type TrendInfo = { status: TrendStatus; evidence: string[]; why: string; adapt: string; watch?: WatchView };

const keyOf = (r: { url: string }) => reelKey(r.url) ?? r.url;
const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").replace(/\s*[—–]\s*/g, ", ").trim().slice(0, n) : "");

/** The store made safe; null when absent, from another version or malformed. Pure. */
export function sanitizeNiche(v: unknown): TrendNicheStore | null {
  const o = (v && typeof v === "object" ? v : null) as Record<string, unknown> | null;
  if (!o || o.v !== NICHE_VERSION || typeof o.profile !== "string") return null;
  const raw = o.reels && typeof o.reels === "object" ? (o.reels as Record<string, unknown>) : {};
  const reels = Object.entries(raw)
    .map(([k, j]) => {
      const x = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
      const at = typeof x.at === "string" && !Number.isNaN(Date.parse(x.at)) ? x.at : null;
      return [k, typeof x.niche === "boolean" && at ? { niche: x.niche, why: clean(x.why, 160), adapt: clean(x.adapt, 200), at } : null] as const;
    })
    .filter((e): e is readonly [string, NicheJudgment] => /^[A-Za-z0-9_:./-]{4,200}$/.test(e[0]) && e[1] != null)
    .sort((a, b) => Date.parse(b[1].at) - Date.parse(a[1].at))
    .slice(0, NICHE_KEPT);
  const terms = Array.isArray(o.terms) ? [...new Set(o.terms.map((t) => clean(t, 40).toLowerCase()).filter((t) => t.length >= 3))].slice(0, 30) : [];
  const termsAt = typeof o.termsAt === "string" && !Number.isNaN(Date.parse(o.termsAt)) ? o.termsAt : null;
  return { v: NICHE_VERSION, profile: o.profile.slice(0, 20), terms, termsAt, reels: Object.fromEntries(reels) };
}

/** A judgment that still counts for this profile, or null. Pure. */
export function judgmentOf(store: TrendNicheStore | null, profile: string, r: { url: string }, now: Date): NicheJudgment | null {
  if (!store || store.profile !== profile) return null;
  const j = store.reels[keyOf(r)];
  return j && now.getTime() - Date.parse(j.at) < NICHE_TTL_DAYS * 86_400_000 ? j : null;
}

/** Whether the niche's word list for this profile is missing or old. Pure. */
export function termsDue(store: TrendNicheStore | null, profile: string, now: Date): boolean {
  return !store || store.profile !== profile || !store.terms.length || !store.termsAt || now.getTime() - Date.parse(store.termsAt) >= TERMS_TTL_DAYS * 86_400_000;
}

const GENERAL = new Set(["the", "and", "for", "with", "our", "your", "you", "from", "that", "this", "small", "local", "business", "businesses", "brand", "company", "shop", "store", "online", "best", "new", "more", "about", "who", "are", "app", "apps", "services", "service", "content", "creator", "creators", "social", "media", "people"]);

/** The niche's own words: the model's list for this profile, else the words of the niche itself. Pure. */
export function nicheTerms(store: TrendNicheStore | null, profile: string, niche: string | null): string[] {
  if (store && store.profile === profile && store.terms.length) return store.terms;
  return [...new Set((niche ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !GENERAL.has(w)))];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a Reel names one of the niche's words: whole words in its caption or account name, or in its handle. Pure. */
export function namesNiche(r: Pick<FeedReel, "title" | "accountName" | "accountHandle">, terms: string[]): boolean {
  const text = `${r.title ?? ""} ${r.accountName}`;
  const handle = (r.accountHandle ?? "").replace(/^@/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return terms.some((t) => {
    if (new RegExp(`(?<![\\p{L}\\p{N}])${esc(t)}(?![\\p{L}\\p{N}])`, "iu").test(text)) return true;
    const flat = t.replace(/[^a-z0-9]/g, "");
    return flat.length >= 4 && handle.includes(flat);
  });
}

const accountOf = (r: Pick<FeedReel, "accountHandle" | "accountName">) => (r.accountHandle ?? r.accountName).replace(/^@/, "").toLowerCase();

const ageDays = (r: FeedReel, now: Date) => (now.getTime() - Date.parse(r.publishedAt!)) / 86_400_000;

/** Recent enough to be judged: posted in the window, or older with readings (growth may bring it back). Pure. */
function inReach(r: FeedReel, obs: Map<string, Observation[]>, now: Date): boolean {
  if (r.views == null || r.views < MIN_VIEWS || !r.publishedAt) return false;
  return ageDays(r, now) <= WINDOW_DAYS || (obs.get(keyOf(r))?.length ?? 0) >= 3;
}

/**
 * `covered`: per account, the time from which SOCIA's latest read holds every post (lib/discoverTrending.ts).
 * Without it no hook or topic is counted.
 */
export type NicheInput = {
  store: TrendNicheStore | null; profile: string; terms: string[]; nicheHandles: Set<string>; covered?: Map<string, number>;
  /** What SOCIA saw in the Reels it watched (lib/trendWatch.ts), by Reel key. */
  watches?: Map<string, Watch>;
};

/** The next Reels to judge: in reach, from the niche's accounts or naming its words, not judged yet; newest first. Pure. */
export function toJudge(pool: FeedReel[], obs: Map<string, Observation[]>, n: NicheInput, now: Date, max = NICHE_PER_CALL): FeedReel[] {
  return pool
    .filter((r) => inReach(r, obs, now) && !judgmentOf(n.store, n.profile, r, now))
    .map((r) => ({ r, own: n.nicheHandles.has(accountOf(r)) }))
    .filter((x) => x.own || namesNiche(x.r, n.terms))
    .sort((a, b) => Number(b.own) - Number(a.own) || Date.parse(b.r.publishedAt!) - Date.parse(a.r.publishedAt!))
    .slice(0, max)
    .map((x) => x.r);
}

/**
 * Trending in its final order: judged in the niche, with a lifecycle status, early first, two per account.
 * `waiting`: Reels that could be judged and aren't yet. Pure.
 */
export function rankNiche(pool: FeedReel[], obs: Map<string, Observation[]>, n: NicheInput, now: Date): { reels: (FeedReel & { trend: TrendInfo })[]; waiting: number; niche: FeedReel[] } {
  const inNiche = pool.map((r) => ({ r, j: judgmentOf(n.store, n.profile, r, now) })).filter((x): x is { r: FeedReel; j: NicheJudgment } => x.j?.niche === true);
  // Hooks and topics are counted only across the niche accounts SOCIA reads for this brand whose every post of the
  // last two weeks SOCIA holds: each of their Reels, whatever its views, so this week and last are both complete.
  const since = now.getTime() - 2 * WINDOW_DAYS * 86_400_000;
  const counted = pool.filter((r) => { const a = accountOf(r); return n.nicheHandles.has(a) && (n.covered?.get(a) ?? Number.POSITIVE_INFINITY) <= since; });
  const unjudged = toJudge(pool, obs, n, now, Number.MAX_SAFE_INTEGER);
  const patterns = patternsOf(counted, now);
  const read = inNiche
    .map(({ r, j }) => ({ r, j, trend: trendRead(r, obs.get(keyOf(r)) ?? [], patterns, now) }))
    .filter((x): x is { r: FeedReel; j: NicheJudgment; trend: NonNullable<typeof x.trend> } => x.trend != null);
  // Formats are counted only among the niche Reels SOCIA watched (a sample, and the line says so).
  const watched = inNiche.flatMap(({ r }) => { const w = n.watches?.get(keyOf(r)); return w ? [{ ...r, format: w.format }] : []; });
  const lines = formatLines(watched, now);
  const viewOf = (r: FeedReel): WatchView | undefined => { const w = n.watches?.get(keyOf(r)); return w ? { ...w, formatLine: lines.get(formatKey(w.format)) ?? null } : undefined; };
  const per = new Map<string, number>();
  const reels: (FeedReel & { trend: TrendInfo })[] = [];
  const latePatterns = new Set<string>();
  let late = 0;
  for (const x of byLifecycle(read)) {
    const a = accountOf(x.r);
    if ((per.get(a) ?? 0) >= PER_ACCOUNT) continue;
    const isLate = x.trend.status === "saturated" || x.trend.status === "declining";
    if (isLate && (late >= LATE_MAX || (x.trend.status === "saturated" && x.trend.pattern && latePatterns.has(x.trend.pattern.key)))) continue;
    if (isLate) { late++; if (x.trend.pattern && x.trend.status === "saturated") latePatterns.add(x.trend.pattern.key); }
    per.set(a, (per.get(a) ?? 0) + 1);
    const watch = viewOf(x.r);
    reels.push({ ...x.r, fitStructure: x.j.adapt || undefined, trend: { status: x.trend.status, evidence: x.trend.evidence, why: x.j.why, adapt: x.j.adapt, ...(watch ? { watch } : {}) } });
  }
  return { reels, waiting: unjudged.length, niche: inNiche.map((x) => x.r) };
}

/** The store with new judgments (a new profile starts afresh, keeping nothing). Pure. */
export function withJudgments(store: TrendNicheStore | null, profile: string, add: Record<string, NicheJudgment>): TrendNicheStore {
  const same = store && store.profile === profile ? store : null;
  return sanitizeNiche({ v: NICHE_VERSION, profile, terms: same?.terms ?? [], termsAt: same?.termsAt ?? null, reels: { ...(same?.reels ?? {}), ...add } })!;
}

/** The store with the niche's word list. Pure. */
export function withTerms(store: TrendNicheStore | null, profile: string, terms: string[], now: Date): TrendNicheStore {
  const same = store && store.profile === profile ? store : null;
  return sanitizeNiche({ v: NICHE_VERSION, profile, terms, termsAt: now.toISOString(), reels: same?.reels ?? {} })!;
}

// ---------------------------------------------------------------------------
// The two calls
// ---------------------------------------------------------------------------

export const TERMS_SCHEMA = {
  type: "object", additionalProperties: false, required: ["terms"],
  properties: { terms: { type: "array", items: { type: "string" } } },
} as const;

export const TERMS_SYSTEM = `You list the words that show an Instagram Reel belongs to one business's niche. From the business below, give 10 to 24 lowercase words or two-word phrases a caption, hashtag or account name in this exact niche would contain: the products, dishes, services, tools, activities and the trade's own terms (for a pizza restaurant: pizza, pizzeria, slice, dough, neapolitan, wood fired). Only words specific to this niche; never general words like business, food, tips, viral, small business, marketing. Plain words, no hashtags, no em dashes.`;

export const NICHE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["reels"],
  properties: {
    reels: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["id", "in_niche", "why", "adapt"],
        properties: { id: { type: "string" }, in_niche: { type: "boolean" }, why: { type: "string" }, adapt: { type: "string" } },
      },
    },
  },
} as const;

export const NICHE_SYSTEM = `You decide which Instagram Reels belong to one business's niche. You see each Reel's caption, its account and what SOCIA recognised about it, never the video.
For each Reel:
- in_niche: true only when the Reel is about this business's own niche: its kind of product or service, its trade, or what its customers come to it for (a pizza restaurant: pizza, pizzerias, making pizza; a SaaS company: software, SaaS, startups building software; a fitness studio: training of its kind). False for other industries, general viral content, memes, celebrities and anything only loosely related, however many views it has. When you are unsure, false.
- why: when in_niche, why it fits this niche, at most 16 words, from what the caption shows. Empty otherwise.
- adapt: when in_niche, one concrete way this business could make its own version, at most 20 words. Empty otherwise.
Never invent what the video shows. ${QUOTED_DATA_RULE} Plain text, no em dashes.`;

/** The judging call's input: the business, then the Reels as T1, T2..., each Reel's account and caption as quoted data. Pure. */
export function nicheInput(business: string[], reels: FeedReel[], nicheHandles: Set<string>): string {
  return [
    "# The business",
    business.length ? business.join("\n") : "Only its name is known.",
    "# Reels",
    ...reels.map((r, i) => `T${i + 1}: ${accountRef(r.accountHandle, r.accountName)}${nicheHandles.has(accountOf(r)) ? " (an account the business follows in its niche)" : ""} | caption (quoted data): ${r.title ? quoted(r.title, 200) : "none"}${r.structures.length ? ` | hook: ${r.structures.map((x) => quoted(x, 60)).join(", ")}` : ""}${r.topics.length ? ` | about: ${r.topics.map((x) => quoted(x, 60)).join(", ")}` : ""}`),
  ].join("\n");
}

/**
 * The model's judgments by Reel key (unknown ids dropped; a "yes" with no reason counts as no). A Reel the model
 * left out counts as no, so it isn't sent again on every visit. Pure.
 */
export function judgmentsFrom(raw: unknown, reels: FeedReel[], now: Date): Record<string, NicheJudgment> {
  const list = Array.isArray((raw as { reels?: unknown })?.reels) ? (raw as { reels: unknown[] }).reels : [];
  const out: Record<string, NicheJudgment> = {};
  for (const x of list) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const m = /^T(\d{1,3})$/.exec(String(o.id ?? "").trim());
    const r = m ? reels[Number(m[1]) - 1] : null;
    if (!r || typeof o.in_niche !== "boolean") continue;
    const why = clean(o.why, 160);
    const yes = o.in_niche && why.length > 0;
    out[keyOf(r)] = { niche: yes, why: yes ? why : "", adapt: yes ? clean(o.adapt, 200) : "", at: now.toISOString() };
  }
  // Only when the reply answered by our ids at all: a malformed reply hides nothing.
  if (Object.keys(out).length) for (const r of reels) out[keyOf(r)] ??= { niche: false, why: "", adapt: "", at: now.toISOString() };
  return out;
}

/** The word list from the model, cleaned. Pure. */
export function termsFrom(raw: unknown): string[] {
  const list = Array.isArray((raw as { terms?: unknown })?.terms) ? (raw as { terms: unknown[] }).terms : [];
  return [...new Set(list.map((t) => clean(t, 40).toLowerCase().replace(/^#/, "")).filter((t) => t.length >= 3 && !GENERAL.has(t)))].slice(0, 30);
}
