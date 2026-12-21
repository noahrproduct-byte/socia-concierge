// How good a source an account is, from what SOCIA already read about it (research plan P3: account quality and
// filtering irrelevant viral content). Free code only: no model call, no new API, no scraping. Pure.
//
// Two jobs:
//  1. Repost accounts. A page that reposts other people's videos goes viral on work it didn't make, so nothing about
//     how it films or edits can be learned from it, and its results say nothing about a business like the brand's.
//     Signals are in the captions and the bio: crediting many different creators, or the usual repost disclaimers.
//     A business that credits the same videographer on its own videos is not a repost account.
//  2. A grade (strong, usable, thin) with its reasons in plain words, for ordering sources and for the status page.
//     It is a grade with reasons, never a score shown to a customer.
import type { GateAccount, GatePost } from "./relevance";

const DAY = 86_400_000;

/** "credit: @x", "via @x", "🎥 @x", "repost @x": the handle credited, lower-cased; null when the caption credits nobody. */
export function creditedHandle(caption: string | null | undefined): string | null {
  if (!caption) return null;
  const m = caption.match(/(?:\b(?:credits?|cr|vc|via|rp|repost(?:ed)?(?: from)?|regram(?: from)?|video by|shot by|filmed by)\b|[🎥📹📸🎬])\s*[:：\-–]?\s*@([A-Za-z0-9._]{2,30})/iu);
  return m ? m[1].toLowerCase().replace(/\.+$/, "") : null;
}

const DISCLAIMER = /\bdm (?:us |me )?for (?:credit|removal)|\bno copyright (?:infringement )?(?:is )?intended|\ball rights (?:belong|go|reserved) to (?:the |their |its )?(?:respective |rightful |original )?owners?|\bcredit(?:s)? (?:goes |go )?to (?:the |its |their )?(?:respective |rightful |original )?(?:owners?|creators?)|\bcredit unknown|\bunknown credit|\bwe (?:do not|don'?t) own (?:this|these|any|the)|\bsubmit your (?:video|clip)s?/i;

/** A caption or bio carrying the usual repost disclaimer. */
export const repostDisclaimer = (text: string | null | undefined): boolean => Boolean(text && DISCLAIMER.test(text));

/** At least this many captioned posts before a share means anything. */
export const REPOST_MIN_POSTS = 5;
/** Crediting other creators on this share of posts, across at least REPOST_MIN_HANDLES different creators, is a repost account. */
export const REPOST_SHARE = 0.4;
export const REPOST_MIN_HANDLES = 3;
/** The disclaimer on this share of posts is enough alone. */
export const DISCLAIMER_SHARE = 0.2;

export type RepostRead = { reposts: boolean; creditShare: number | null; creditedHandles: number; disclaimerShare: number | null; bioDisclaimer: boolean };

export function repostRead(a: GateAccount): RepostRead {
  const captioned = a.posts.filter((p) => p.caption && p.caption.trim());
  const own = a.handle.toLowerCase();
  const credits = captioned.map((p) => creditedHandle(p.caption)).filter((h): h is string => Boolean(h) && h !== own);
  const handles = new Set(credits).size;
  const enough = captioned.length >= REPOST_MIN_POSTS;
  const creditShare = enough ? credits.length / captioned.length : null;
  const disclaimerShare = enough ? captioned.filter((p) => repostDisclaimer(p.caption)).length / captioned.length : null;
  const bioDisclaimer = repostDisclaimer(a.bio);
  const reposts =
    (creditShare != null && creditShare >= REPOST_SHARE && handles >= REPOST_MIN_HANDLES) ||
    (disclaimerShare != null && disclaimerShare >= DISCLAIMER_SHARE) ||
    // The bio says it outright, and at least one post credits someone else.
    (bioDisclaimer && credits.length > 0);
  return { reposts, creditShare, creditedHandles: handles, disclaimerShare, bioDisclaimer };
}

export type Grade = "strong" | "usable" | "thin";
export type Quality = {
  grade: Grade;
  reasons: string[];
  reelsIn90Days: number;
  /** Reels a week over the last 90 days, one decimal. */
  perWeek: number;
  /** One Reel far above the rest and nothing else above its usual: one result, not a pattern. */
  oneHit: boolean;
  measuredOnViews: number;
};

const isReel = (p: GatePost) => !p.format || /reel|short|video/i.test(p.format);
const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const STRONG = { reelsIn90Days: 8, measured: 5 } as const;
export const THIN_BELOW = 5;

export function accountQuality(a: GateAccount, now: Date): Quality {
  const reels = a.posts.filter(isReel);
  const recent = reels.filter((p) => p.publishedAt && Number.isFinite(Date.parse(p.publishedAt)) && (now.getTime() - Date.parse(p.publishedAt)) / DAY <= 90);
  const views = reels.map((p) => p.views).filter((v): v is number => typeof v === "number" && v > 0).sort((x, y) => y - x);
  const med = median(views);
  const oneHit = views.length >= 5 && med != null && views[0] >= 10 * med && views[1] < 2 * med;
  const reasons: string[] = [];
  let grade: Grade = "usable";
  if (recent.length < THIN_BELOW) { grade = "thin"; reasons.push(`only ${recent.length} Reels in 90 days, too few to know its usual`); }
  else if (views.length >= STRONG.measured && recent.length >= STRONG.reelsIn90Days && !oneHit) { grade = "strong"; reasons.push(`${recent.length} Reels in 90 days, ${views.length} with views`); }
  else {
    if (views.length < STRONG.measured) reasons.push(`views on ${views.length} Reels only, so results rest on likes and comments`);
    if (recent.length < STRONG.reelsIn90Days) reasons.push(`${recent.length} Reels in 90 days`);
  }
  if (oneHit) reasons.push("one Reel far above the rest: one result, not a pattern");
  return { grade, reasons, reelsIn90Days: recent.length, perWeek: Math.round((recent.length / (90 / 7)) * 10) / 10, oneHit, measuredOnViews: views.length };
}

const ORDER: Record<Grade, number> = { strong: 0, usable: 1, thin: 2 };
/** Sources best first; the order found is kept inside a grade. */
export function bestSourcesFirst<T>(list: T[], gradeOf: (x: T) => Grade): T[] {
  return list.map((x, i) => ({ x, i })).sort((a, b) => ORDER[gradeOf(a.x)] - ORDER[gradeOf(b.x)] || a.i - b.i).map((e) => e.x);
}
