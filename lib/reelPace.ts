// How one of the account's own Reels is doing so far, for Home's "Your latest Reels" (components/dashboard/LatestReels.tsx).
// The comparison is its views against the account's usual (the median views per post, the same number Home shows as
// "Usual views per post"). No views read means no verdict, never zero; a Reel under a day old is too early to judge.

export type ReelVerdict = { label: string; tone: "up" | "even" | "down" | "early" };

const DAY_MS = 86_400_000;

export function reelVerdict(views: number | null, usual: number | null, publishedIso: string, nowMs: number): ReelVerdict | null {
  if (views == null) return null;
  const age = nowMs - new Date(publishedIso).getTime();
  if (!Number.isFinite(age)) return null;
  if (age < DAY_MS) return { label: "Too early to tell", tone: "early" };
  if (usual == null || usual <= 0) return null;
  const r = views / usual;
  const x = r >= 10 ? Math.round(r) : Math.round(r * 10) / 10;
  if (r >= 1.25) return { label: `${x}× your usual`, tone: "up" };
  if (r <= 0.8) return { label: `${x}× your usual`, tone: "down" };
  return { label: "About your usual", tone: "even" };
}
