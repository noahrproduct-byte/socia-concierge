// The relevance check for research accounts (research plan R0.5, section 5.3). Pure.
//
// Stage A is code only and free: from an account's own recent posts (the Business Discovery read SOCIA already
// makes) it checks that the account is active, has measured Reels, writes in the brand's language, isn't mostly
// giveaways or comment-for-link bait, isn't one the customer removed, and isn't the brand's own. Unknown is never a
// failure: a short brand text gives no language, a bio with no place gives no place.
//
// Stage B is one model judgement per account (extending the niche check): category, products, audience and type,
// each with a reason. The model judges; code decides (decideRelevance). Its call isn't wired yet: it needs the
// paid evaluation on the labelled set first, which needs Noah's budget.
//
// Everything here runs only when RELEVANCE_CHECK is "1". Off, every path is as it was (rollback: unset it).

import { repostRead } from "./accountQuality";
import { baitKind } from "@/lib/trendSignals";

/** RELEVANCE_CHECK is "1". Off by default until it is evaluated. */
export const relevanceCheckOn = (): boolean => process.env.RELEVANCE_CHECK?.trim() === "1";

/** Bumped when a rule below changes, so a stored verdict can be re-checked. */
export const RELEVANCE_RULE_V = 2;

const DAY = 86_400_000;

export type GatePost = { caption: string | null; publishedAt: string | null; views: number | null; format?: string | null };
export type GateAccount = { handle: string; name: string | null; bio: string | null; posts: GatePost[] };

export type GateFail = "inactive" | "own_account" | "dismissed" | "language" | "bait" | "reposts";
export type Evidence = "views" | "likes_only" | "thin";

export type StageA = {
  pass: boolean;
  fails: GateFail[];
  evidence: Evidence;
  language: Lang | null;
  place: string | null;
  baitShare: number | null;
  postsIn90Days: number;
  lastPostAt: string | null;
};

// ---- language: script, then stop words for the common Latin-script languages ----------------------------------

export type Lang = "en" | "es" | "pt" | "fr" | "de" | "it" | "nl" | "latin" | "cyrillic" | "arabic" | "hebrew" | "devanagari" | "thai" | "cjk" | "hangul";

const SCRIPTS: [Lang, RegExp][] = [
  ["cyrillic", /[\u0400-\u04FF]/g], ["arabic", /[\u0600-\u06FF]/g], ["hebrew", /[\u0590-\u05FF]/g],
  ["devanagari", /[\u0900-\u097F]/g], ["thai", /[\u0E00-\u0E7F]/g], ["hangul", /[\uAC00-\uD7AF]/g],
  ["cjk", /[\u3040-\u30FF\u4E00-\u9FFF]/g],
];
const STOP: Record<"en" | "es" | "pt" | "fr" | "de" | "it" | "nl", string[]> = {
  en: ["the", "and", "you", "your", "with", "this", "for", "that", "our", "are", "what", "how"],
  es: ["el", "la", "los", "las", "que", "con", "para", "una", "por", "del", "tu", "más"],
  pt: ["o", "os", "que", "com", "para", "uma", "não", "você", "do", "da", "seu", "mais"],
  fr: ["le", "la", "les", "et", "des", "pour", "avec", "une", "est", "vous", "dans", "pas"],
  de: ["der", "die", "das", "und", "mit", "für", "ist", "nicht", "ein", "eine", "auf", "dein"],
  it: ["il", "che", "con", "per", "una", "del", "della", "non", "sono", "di", "gli", "tuo"],
  nl: ["de", "het", "een", "en", "van", "met", "voor", "niet", "zijn", "jouw", "ook", "maar"],
};

/** The language a text is written in, or null when it is too short or too mixed to tell. Pure. */
export function detectLanguage(text: string | null | undefined): Lang | null {
  const t = (text ?? "").replace(/https?:\/\/\S+|[#@][\p{L}\p{N}_.]+/gu, " ");
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  if (letters < 20) return null;
  for (const [lang, re] of SCRIPTS) if ((t.match(re) ?? []).length / letters > 0.3) return lang;
  const words = t.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < 6) return null;
  const score = (Object.keys(STOP) as (keyof typeof STOP)[]).map((l) => [l, words.filter((w) => STOP[l].includes(w)).length] as const).sort((a, b) => b[1] - a[1]);
  const [best, second] = score;
  if (best[1] < 2 || best[1] < second[1] * 1.5) return "latin";
  return best[0];
}

/** Whether two detected languages clash. Unknown, or a Latin text that couldn't be told apart, never clashes. Pure. */
export const languagesClash = (brand: Lang | null, account: Lang | null): boolean =>
  !!brand && !!account && brand !== "latin" && account !== "latin" && brand !== account;

// ---- place ----------------------------------------------------------------------------------------------------

/** A place the bio names ("📍 Nashville, TN", "based in Berlin"), or null. Shown and stored, never a failure. Pure. */
export function placeOf(bio: string | null | undefined): string | null {
  const b = (bio ?? "").replace(/\s+/g, " ");
  const m = /📍\s*([^|•\n]{2,40})/u.exec(b) ?? /\b(?:based in|located in|serving)\s+([A-Z][\p{L}.'-]+(?:[ ,]+[A-Z][\p{L}.'-]+){0,3})/u.exec(b);
  return m ? m[1].trim().replace(/[.,;:!]+$/, "") : null;
}

// ---- Stage A ----------------------------------------------------------------------------------------------------

/** At least 4 posts in 90 days and one in the last 30. */
export const ACTIVE = { recentDays: 30, windowDays: 90, minInWindow: 4 } as const;
/** At least 5 Reels with views make "views" evidence; fewer with likes are "likes_only" (weaker). */
export const MIN_MEASURED_REELS = 5;
/** Half or more of the recent posts being giveaways or comment-for-link fails the account. */
export const MAX_BAIT_SHARE = 0.5;

export function stageA(
  a: GateAccount,
  ctx: { now: Date; brandLanguage: Lang | null; dismissed: Set<string> | null; isOwn: (a: GateAccount) => boolean },
): StageA {
  const fails: GateFail[] = [];
  const handle = a.handle.toLowerCase();
  if (ctx.isOwn(a)) fails.push("own_account");
  if (ctx.dismissed?.has(handle)) fails.push("dismissed");

  const times = a.posts.map((p) => (p.publishedAt ? Date.parse(p.publishedAt) : NaN)).filter((t) => Number.isFinite(t));
  const age = (t: number) => (ctx.now.getTime() - t) / DAY;
  const postsIn90Days = times.filter((t) => age(t) <= ACTIVE.windowDays).length;
  const last = times.length ? Math.max(...times) : null;
  if (postsIn90Days < ACTIVE.minInWindow || last == null || age(last) > ACTIVE.recentDays) fails.push("inactive");

  const reels = a.posts.filter((p) => !p.format || /reel|short|video/i.test(p.format));
  const measured = reels.filter((p) => typeof p.views === "number" && p.views > 0).length;
  const evidence: Evidence = measured >= MIN_MEASURED_REELS ? "views" : reels.length ? "likes_only" : "thin";

  const captioned = a.posts.filter((p) => p.caption && p.caption.trim());
  const baitShare = captioned.length ? captioned.filter((p) => baitKind(p.caption)).length / captioned.length : null;
  if (baitShare != null && captioned.length >= 4 && baitShare >= MAX_BAIT_SHARE) fails.push("bait");

  // A page that reposts other people's videos teaches nothing about making them (lib/research/accountQuality.ts).
  if (repostRead(a).reposts) fails.push("reposts");

  const language = detectLanguage([a.bio, ...captioned.slice(0, 12).map((p) => p.caption)].join("\n"));
  if (languagesClash(ctx.brandLanguage, language)) fails.push("language");

  return { pass: fails.length === 0, fails, evidence, language, place: placeOf(a.bio), baitShare, postsIn90Days, lastPostAt: last == null ? null : new Date(last).toISOString() };
}

// ---- Stage B: the model judges, code decides -------------------------------------------------------------------

export const ACCOUNT_TYPES = ["direct", "similar", "leader", "local", "inspiration", "none"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type StageB = {
  category: "same" | "related" | "different";
  products: "same" | "overlapping" | "different";
  audience: "same" | "different" | "unclear";
  type: AccountType;
  why: string;
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | null => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : null);

/** One model verdict, checked field by field; null when any field is missing or outside its values. Pure. */
export function parseStageB(raw: unknown): StageB | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const category = pick(r.category, ["same", "related", "different"] as const);
  const products = pick(r.products, ["same", "overlapping", "different"] as const);
  const audience = pick(r.audience, ["same", "different", "unclear"] as const);
  const type = pick(r.type, ACCOUNT_TYPES);
  if (!category || !products || !audience || !type) return null;
  return { category, products, audience, type, why: typeof r.why === "string" ? r.why.replace(/\s+/g, " ").trim().slice(0, 200) : "" };
}

export type Decision = { use: "niche" | "inspiration" | "no"; classification: "direct_competitor" | "similar" | "inspiration" | "adjacent_competitor" | null; reason: string };

/**
 * Whether an account becomes a research source, from Stage A and (when it ran) Stage B. An account is a niche
 * source only when it passes Stage A and its category isn't different. It is inspiration only when the brand allows
 * inspiration and the model calls it that; a language or place mismatch doesn't stop inspiration. Pure.
 */
export function decideRelevance(a: StageA, b: StageB | null, opts: { allowInspiration: boolean }): Decision {
  const hard = a.fails.filter((f) => f !== "language");
  if (hard.length) return { use: "no", classification: null, reason: hard.join(", ") };
  if (b && b.type === "inspiration") {
    return opts.allowInspiration ? { use: "inspiration", classification: "inspiration", reason: b.why || "inspiration" } : { use: "no", classification: null, reason: "inspiration, not allowed for this brand" };
  }
  if (a.fails.includes("language")) return { use: "no", classification: null, reason: "language" };
  if (!b) return { use: "niche", classification: null, reason: "passed the code checks; not judged by the model" };
  if (b.category === "different" || b.type === "none") return { use: "no", classification: null, reason: b.why || "different category" };
  const classification = b.type === "direct" || b.type === "local" ? "direct_competitor" : b.type === "similar" ? "similar" : "adjacent_competitor";
  return { use: "niche", classification, reason: b.why || b.type };
}

/** What a verdict stores in discovered_accounts.verdict (supabase/relevance-check.sql). Pure. */
export const verdictRow = (a: StageA, b: StageB | null, d: Decision, now: Date) => ({
  rule_v: RELEVANCE_RULE_V, checked_at: now.toISOString(), use: d.use, reason: d.reason,
  fails: a.fails, evidence: a.evidence, language: a.language, place: a.place, bait_share: a.baitShare,
  ...(b ? { category: b.category, products: b.products, audience: b.audience, type: b.type, why: b.why } : {}),
});
