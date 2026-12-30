// How the account's own Reels are doing, for Home's "Your latest Reels" (components/dashboard/LatestReels.tsx).
// Ages are measured at the moment Instagram's views were read (the snapshot's media_read_at), never from today, so a
// stale sync can't make a Reel look slow. A Reel a week or older is compared with the middle views of the account's
// other Reels that were also a week or older then (at least MIN_OTHERS of them). A younger Reel is too new to judge:
// it can only show as already ahead, never as behind. Collab posts another account published are not the account's own
// and are left out. Without views, a read time or enough Reels to compare with, there is no verdict; never zero.

import type { PostCard } from "./overview";

export type ReelVerdict = { label: string; spoken: string; tone: "up" | "even" | "down" | "early" };

const DAY_MS = 86_400_000;
export const SETTLED_DAYS = 7;
export const MIN_OTHERS = 5;

/** The account's own Reels, newest first (posts arrive newest first from lib/overview.ts postCards). */
export const ownReels = (posts: PostCard[]): PostCard[] => posts.filter((p) => p.isVideo && !p.collabWith);

/** What the rule needs of a post. */
export type Viewed = Pick<PostCard, "id" | "views" | "published">;

const ageAt = (p: Viewed, readMs: number) => readMs - Date.parse(p.published);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** How old `p` was when its numbers were read: "settled" a week or older, "young" under a week, "unknown" without a
 *  usable read time or publish date. Only a settled post may be called behind. */
export function ageWhenRead(p: Pick<PostCard, "published">, readIso: string | null): "settled" | "young" | "unknown" {
  const age = readIso ? Date.parse(readIso) - Date.parse(p.published) : NaN;
  if (!Number.isFinite(age) || age < 0) return "unknown";
  return age >= SETTLED_DAYS * DAY_MS ? "settled" : "young";
}

/** The middle views of the other own Reels that were a week or older when read; null with fewer than MIN_OTHERS. */
export function usualFor(reel: Viewed, reels: Viewed[], readMs: number): number | null {
  const others = reels
    .filter((r) => r.id !== reel.id && r.views != null && ageAt(r, readMs) >= SETTLED_DAYS * DAY_MS)
    .map((r) => r.views as number);
  return others.length >= MIN_OTHERS ? median(others) : null;
}

function times(r: number): string {
  return String(r >= 10 ? Math.round(r) : Math.round(r * 10) / 10);
}

export function reelVerdict(reel: PostCard, reels: PostCard[], readIso: string | null): ReelVerdict | null {
  if (reel.views == null || !readIso) return null;
  const readMs = Date.parse(readIso);
  const age = ageAt(reel, readMs);
  if (!Number.isFinite(age) || age < 0) return null;
  const usual = usualFor(reel, reels, readMs);
  const settled = age >= SETTLED_DAYS * DAY_MS;
  const r = usual != null && usual > 0 ? reel.views / usual : null;
  if (!settled) {
    if (r != null && r >= 1.25) return { label: `${times(r)}× your usual already`, spoken: `${times(r)} times your usual already`, tone: "up" };
    return { label: "Under a week old", spoken: "Under a week old", tone: "early" };
  }
  if (r == null) return null;
  if (r >= 1.25) return { label: `${times(r)}× your usual`, spoken: `${times(r)} times your usual`, tone: "up" };
  if (r > 0.8) return { label: "About your usual", spoken: "About your usual", tone: "even" };
  if (r < 0.1) return { label: "Well below your usual", spoken: "Well below your usual", tone: "down" };
  return { label: `${times(r)}× your usual`, spoken: `${times(r)} times your usual`, tone: "down" };
}

// ---- the same rule for any post, and for one number on a tile ----
// "Your usual views" is worked out this way everywhere (docs/team/decisions.md, 2026-12-29): the post drawer, the
// Home tile and Analytics call these; lib/outlook.ts and lib/manager/overview.ts follow the same week and the same
// minimum for their own shapes of post.

/** The account's own posts of the same kind as `p`: Reels with Reels, photo posts with photo posts. */
export const sameKind = (p: PostCard, posts: PostCard[]): PostCard[] => posts.filter((o) => o.isVideo === p.isVideo && !o.collabWith);

const readMsOf = (readIso: string | null): number | null => {
  const ms = readIso ? Date.parse(readIso) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

/** The usual views for `p`: the middle views of the account's other posts of its kind (usualFor). Null without a read time. */
export function usualViewsFor(p: PostCard, posts: PostCard[], readIso: string | null): number | null {
  const readMs = readMsOf(readIso);
  return readMs == null || p.collabWith ? null : usualFor(p, sameKind(p, posts), readMs);
}

/** reelVerdict for any post, against its own kind. A collab post another account published has no verdict. */
export function viewsVerdict(p: PostCard, posts: PostCard[], readIso: string | null): ReelVerdict | null {
  return p.collabWith ? null : reelVerdict(p, sameKind(p, posts), readIso);
}

export type UsualTile = { value: number; kind: "Reel" | "post" };

/** One number for a tile: the middle views of the account's own Reels a week or older when read; of its photo posts
 *  when it has too few Reels. Null with fewer than MIN_OTHERS of either, or no read time. */
export function usualViewsTile(posts: PostCard[], readIso: string | null): UsualTile | null {
  const readMs = readMsOf(readIso);
  if (readMs == null) return null;
  for (const video of [true, false]) {
    const settled = posts
      .filter((p) => p.isVideo === video && !p.collabWith && p.views != null && ageAt(p, readMs) >= SETTLED_DAYS * DAY_MS)
      .map((p) => p.views as number);
    const m = settled.length >= MIN_OTHERS ? median(settled) : null;
    if (m != null) return { value: m, kind: video ? "Reel" : "post" };
  }
  return null;
}

/**
 * How many times its usual views `p` got, among `pool` (posts of its own kind), or null when that can't be said: no
 * views, no read time, fewer than MIN_OTHERS to compare with, or a post under a week old that is not already ahead
 * (it can read as ahead, never as behind).
 */
export function timesUsual(p: Viewed, pool: Viewed[], readIso: string | null): { usual: number; times: number } | null {
  const readMs = readMsOf(readIso);
  if (readMs == null || p.views == null) return null;
  const age = ageAt(p, readMs);
  const usual = usualFor(p, pool, readMs);
  if (!Number.isFinite(age) || age < 0 || usual == null || !(usual > 0)) return null;
  const times = p.views / usual;
  return age >= SETTLED_DAYS * DAY_MS || times >= 1.25 ? { usual, times } : null;
}
