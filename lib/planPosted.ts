// "Already posted" for a planned video (Noah, 2026-12-12): the person can mark a planned video as published even when
// it was filmed, edited and posted outside SOCIA. It is stored on the plan post itself (no table), records whether the
// link was confirmed against the connected account's own posts or only reported by the person, and never publishes
// anything. Pure and browser-safe.

export type PlanPosted = {
  /** when the person marked it */
  at: string;
  /** "platform": linked to a post read from the connected account; "manual": reported by the person (a pasted link, or none) */
  source: "platform" | "manual";
  /** the published post's link, when there is one */
  url?: string;
  /** the platform's id for the post, when it was chosen from the account's own posts */
  mediaId?: string;
  /** when the post went out, as the platform says (platform), or when it was marked (manual without a date) */
  publishedAt?: string;
};

const HOSTS = /^(?:www\.|m\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch)$/i;

/** A link to a published post on a platform SOCIA knows, or null. Pure. */
export function postUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (s.length > 400) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || !HOSTS.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);

/** The stored mark, read back and cleaned; null when it isn't one. Pure. */
export function cleanPosted(raw: unknown): PlanPosted | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o || (o.source !== "platform" && o.source !== "manual")) return null;
  const at = iso(o.at) ?? new Date().toISOString();
  const url = postUrl(o.url) ?? undefined;
  const mediaId = typeof o.mediaId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(o.mediaId) ? o.mediaId : undefined;
  // "platform" only with the post it was confirmed against.
  const source = o.source === "platform" && mediaId ? "platform" : "manual";
  return { at, source, ...(url ? { url } : {}), ...(source === "platform" && mediaId ? { mediaId } : {}), ...(iso(o.publishedAt) ? { publishedAt: iso(o.publishedAt) } : {}) };
}

/** One of the account's own published posts, as the Planner offers it to link. */
export type OwnPost = { id: string; caption: string; timestamp: string | null; permalink: string | null; thumb: string | null; type: string | null };

const words = (s: string) => new Set(s.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3));

/**
 * The account's posts most likely to be this planned video, best first: ones whose caption shares words with the
 * plan's title or hook, then the newest. `likely` only when two or more words are shared; nothing is ever linked
 * without the person choosing it. Pure.
 */
export function suggestPosts(plan: { title?: string; hook: string }, posts: OwnPost[], limit = 6): (OwnPost & { likely: boolean })[] {
  const mine = words(`${plan.title ?? ""} ${plan.hook}`);
  return posts
    .map((p) => {
      let shared = 0;
      for (const w of words(p.caption)) if (mine.has(w)) shared++;
      return { ...p, likely: shared >= 2, shared };
    })
    .sort((a, b) => b.shared - a.shared || Date.parse(b.timestamp ?? "") - Date.parse(a.timestamp ?? ""))
    .slice(0, limit)
    .map(({ shared: _s, ...p }) => { void _s; return p; });
}

/** The mark for a post chosen from the account (confirmed by the platform). Pure. */
export const postedFromPlatform = (p: OwnPost, now: Date): PlanPosted => ({
  at: now.toISOString(), source: "platform", mediaId: p.id, ...(p.permalink ? { url: p.permalink } : {}), ...(p.timestamp ? { publishedAt: p.timestamp } : {}),
});

/** The mark the person reported: a pasted link, or none. Pure. */
export const postedByHand = (url: string | null, now: Date): PlanPosted => ({ at: now.toISOString(), source: "manual", ...(url ? { url } : {}) });
