// "Already posted" for a planned video (Noah, 2026-12-12): the person can mark a planned video as published even when
// it was filmed, edited and posted outside SOCIA. It is stored on the plan post itself (no table), records whether the
// link was confirmed against the connected account's own posts or only reported by the person, and never publishes
// anything. Matching a plan to the account's posts is deterministic (words, dates, platform): no AI, no credits.
// Pure and browser-safe.

import { dateForWeekday, weekdayIndex } from "./scheduling";

export type PostPlatform = "instagram" | "facebook" | "youtube" | "tiktok";
const PLATFORMS: readonly PostPlatform[] = ["instagram", "facebook", "youtube", "tiktok"];
export const PLATFORM_WORD: Record<PostPlatform, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };

export type PlanPosted = {
  /** when the person marked it */
  at: string;
  /** "platform": linked to a post read from the connected account; "manual": reported by the person (a pasted link, or none) */
  source: "platform" | "manual";
  /** where it was posted: the chosen post's platform, or the pasted link's */
  platform?: PostPlatform;
  /** the published post's link, when there is one */
  url?: string;
  /** the platform's id for the post, when it was chosen from the account's own posts */
  mediaId?: string;
  /** when the post went out, as the platform says (platform), or when it was marked (manual without a date) */
  publishedAt?: string;
};

const HOSTS: [RegExp, PostPlatform][] = [
  [/^(?:www\.|m\.)?instagram\.com$/i, "instagram"],
  [/^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/i, "tiktok"],
  [/^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)$/i, "youtube"],
  [/^(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.watch)$/i, "facebook"],
];

/** The platform a post link belongs to, or null when it isn't an https link to one SOCIA knows. Pure. */
export function linkPlatform(raw: unknown): PostPlatform | null {
  if (typeof raw !== "string" || raw.trim().length > 400) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return null;
    return HOSTS.find(([re]) => re.test(u.hostname))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** A link to a published post on a platform SOCIA knows, or null. Pure. */
export function postUrl(raw: unknown): string | null {
  return linkPlatform(raw) ? new URL((raw as string).trim()).toString() : null;
}

const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);
const isPlatform = (v: unknown): v is PostPlatform => PLATFORMS.includes(v as PostPlatform);

/** The stored mark, read back and cleaned; null when it isn't one. Pure. */
export function cleanPosted(raw: unknown): PlanPosted | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o || (o.source !== "platform" && o.source !== "manual")) return null;
  const at = iso(o.at) ?? new Date().toISOString();
  const url = postUrl(o.url) ?? undefined;
  const mediaId = typeof o.mediaId === "string" && /^[A-Za-z0-9_.:-]{1,80}$/.test(o.mediaId) ? o.mediaId : undefined;
  // "platform" only with the post it was confirmed against. Marks saved before platforms were recorded were Instagram.
  const source = o.source === "platform" && mediaId ? "platform" : "manual";
  const platform = isPlatform(o.platform) ? o.platform : source === "platform" ? "instagram" : url ? linkPlatform(url) ?? undefined : undefined;
  return {
    at, source,
    ...(platform ? { platform } : {}),
    ...(url ? { url } : {}),
    ...(source === "platform" && mediaId ? { mediaId } : {}),
    ...(iso(o.publishedAt) ? { publishedAt: iso(o.publishedAt) } : {}),
  };
}

/** One of the account's own published posts, as the Planner offers it to link. */
export type OwnPost = { id: string; platform: PostPlatform; caption: string; timestamp: string | null; permalink: string | null; thumb: string | null; type: string | null };

/** "instagram:1789..": one key per post across platforms, for "already linked" and "not this one". Pure. */
export const postKey = (p: { platform?: PostPlatform; id?: string; mediaId?: string }) => `${p.platform ?? "instagram"}:${p.id ?? p.mediaId ?? ""}`;

const STOP = new Set(["this", "that", "with", "your", "what", "when", "they", "them", "have", "from", "will", "just", "here", "there", "about", "into", "than", "then", "were", "been", "more", "most", "very", "make", "made", "like", "only", "over", "some", "even", "also", "which", "while", "would", "could", "should", "their", "these", "those", "every", "after", "before"]);
const words = (s: string) => new Set(s.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w)));

export type PostMatch = OwnPost & { likely: boolean; shared: number };

/**
 * The account's posts most likely to be this planned video, best first. Evidence, all deterministic: words the
 * caption shares with the plan's title, hook and idea; how close the post went out to the planned date; and the
 * plan's platform. Posts already linked to another plan post or published by SOCIA (`taken`) are left out.
 * `likely` needs two shared words and a date within a week of the plan, or three shared words. Pure.
 */
export function matchPosts(
  plan: { title?: string; hook: string; concept?: string; platform?: string },
  posts: OwnPost[],
  opts: { plannedAt?: Date | null; taken?: Set<string>; limit?: number } = {},
): PostMatch[] {
  const mine = words(`${plan.title ?? ""} ${plan.hook} ${plan.concept ?? ""}`);
  const wantPlatform = (plan.platform ?? "").toLowerCase();
  const planned = opts.plannedAt?.getTime() ?? null;
  return posts
    .filter((p) => !opts.taken?.has(postKey(p)))
    .map((p) => {
      let shared = 0;
      for (const w of words(p.caption)) if (mine.has(w)) shared++;
      const at = Date.parse(p.timestamp ?? "");
      const days = planned != null && Number.isFinite(at) ? Math.abs(at - planned) / 86_400_000 : null;
      const near = days != null && days <= 7;
      const samePlatform = wantPlatform ? wantPlatform.includes(p.platform) : true;
      const likely = samePlatform && (shared >= 3 || (shared >= 2 && near));
      const score = shared * 10 + (near ? 5 - Math.min(5, days ?? 5) : 0) + (samePlatform ? 2 : 0);
      return { ...p, likely, shared, score, at: Number.isFinite(at) ? at : 0 };
    })
    .sort((a, b) => b.score - a.score || b.at - a.at)
    .slice(0, opts.limit ?? 8)
    .map(({ score: _s, at: _a, ...p }) => { void _s; void _a; return p; });
}

/** The one match worth asking about ("It looks like you've already posted this video"), or null. Pure. */
export function strongMatch(
  plan: Parameters<typeof matchPosts>[0],
  posts: OwnPost[],
  opts: { plannedAt?: Date | null; taken?: Set<string>; dismissed?: string[] },
): PostMatch | null {
  const skip = new Set([...(opts.taken ?? []), ...(opts.dismissed ?? [])]);
  const [best, next] = matchPosts(plan, posts, { ...opts, taken: skip, limit: 2 });
  // Asked only when one post clearly stands out; two equally good posts are left to the person.
  if (!best?.likely || (next?.likely && next.shared === best.shared)) return null;
  return best;
}

/** The mark for a post chosen from the account (confirmed by the platform). Pure. */
export const postedFromPlatform = (p: OwnPost, now: Date): PlanPosted => ({
  at: now.toISOString(), source: "platform", platform: p.platform, mediaId: p.id, ...(p.permalink ? { url: p.permalink } : {}), ...(p.timestamp ? { publishedAt: p.timestamp } : {}),
});

/** The mark the person reported: a pasted link, or none. Pure. */
export const postedByHand = (url: string | null, now: Date): PlanPosted => {
  const platform = url ? linkPlatform(url) : null;
  return { at: now.toISOString(), source: "manual", ...(platform ? { platform } : {}), ...(url ? { url } : {}) };
};

/** Matches the person said "not this one" to: post keys, newest last, bounded. Pure. */
export function cleanDismissed(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.filter((k): k is string => typeof k === "string" && /^(instagram|facebook|youtube|tiktok):[A-Za-z0-9_.:-]{1,80}$/.test(k));
  return out.length ? [...new Set(out)].slice(-20) : undefined;
}

/**
 * The date a plan's day falls on: the week the plan was made for (made Monday to Wednesday, that week; Thursday to
 * Sunday, the next one, as the Planner puts it on the Calendar), at that weekday. Null for a day that isn't a weekday.
 */
export function plannedDateOf(createdAt: string | null | undefined, day: string): Date | null {
  const made = createdAt ? new Date(createdAt) : null;
  const wd = weekdayIndex(day);
  if (!made || Number.isNaN(made.getTime()) || wd == null) return null;
  const monday = new Date(made.getFullYear(), made.getMonth(), made.getDate() - ((made.getDay() + 6) % 7));
  const forWeek = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + (made.getDay() === 0 || made.getDay() >= 4 ? 7 : 0));
  return dateForWeekday(forWeek, wd);
}
