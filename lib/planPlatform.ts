// The primary platform a plan is written for. It was always "Instagram",
// so a YouTube-only account got Reels, an "Instagram (goals are measured on
// YouTube)" label and a "your primary platform is Instagram" problem it never
// had (a real new account, 2026-11-19). Now: the platforms the person chose,
// in their order, with Instagram first only when they chose it or when it is
// the one connected and nothing else is known. Pure.

const NAMES: Record<string, string> = { instagram: "Instagram", youtube: "YouTube", facebook: "Facebook", tiktok: "TikTok" };

export function primaryPlatform(chosen: readonly string[] | null | undefined, opts: { instagramConnected: boolean; connected?: readonly string[] }): string {
  const named = (chosen ?? []).map((p) => NAMES[String(p).trim().toLowerCase()]).filter((p): p is string => Boolean(p));
  if (named.length) return named[0];
  if (opts.instagramConnected) return "Instagram";
  const other = (opts.connected ?? []).map((p) => NAMES[String(p).trim().toLowerCase()]).find(Boolean);
  return other ?? "Instagram";
}

/** The platform a plan is for and why: the connected one with the most followers, or the only one there is. */
export type PlanPlatform = { name: string; why: "biggest" | "only" | null; audience: number | null; audienceLabel: string | null };

/**
 * Where the brand's biggest audience is, from the counts the platforms report. The list a person chose is one per
 * account, not per brand: a pizzeria with 12,074 followers on Instagram got a week of Shorts for its 364 subscribers
 * (a real plan, 2026-12-20). A count that isn't known never counts as zero; null when there is nothing to go by.
 */
export function biggestPlatform(rows: readonly { platform: string; connected: boolean; audience: number | null; audienceLabel: string }[]): PlanPlatform | null {
  const connected = rows.filter((r) => r.connected && NAMES[r.platform]);
  const known = connected.filter((r) => r.audience != null).sort((a, b) => b.audience! - a.audience!);
  const top = known[0] ?? (connected.length === 1 ? connected[0] : null);
  if (!top) return null;
  return { name: NAMES[top.platform], why: connected.length === 1 ? "only" : "biggest", audience: top.audience, audienceLabel: top.audience != null ? top.audienceLabel : null };
}

/** "For Instagram, your biggest connected audience (12,074 followers)." */
export function platformLine(p: PlanPlatform): string {
  if (p.why === "biggest" && p.audience != null) return `For ${p.name}, your biggest connected audience (${p.audience.toLocaleString("en-US")} ${p.audienceLabel ?? "followers"}).`;
  if (p.why === "only") return `For ${p.name}, the platform you have connected.`;
  return `For ${p.name}.`;
}

/** What the platform calls a short vertical video: a Short on YouTube, a Reel on Instagram and Facebook, a video on TikTok. */
export function shortVideoName(platform: string): string {
  const p = platform.toLowerCase();
  if (p === "youtube") return "Short";
  if (p === "tiktok") return "TikTok video";
  return "Reel";
}
