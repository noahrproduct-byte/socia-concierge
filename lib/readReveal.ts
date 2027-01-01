// The scale in the read reveal (components/ReadReveal.tsx): one tick per post
// SOCIA read, grouped by format. Pure.

const MAX_TICKS = 60;

export type RevealFacts = { followers: number | null; postsSampled: number; standouts?: { text: string; format: string; multiple: number; metric: string; value: number; usual?: number }[] };

/** The post that beat its own account's usual the most, when it reached at least twice that. Older saved reads have no `usual` and are left out. */
export const bestPost = (f: RevealFacts) =>
  [...(f.standouts ?? [])].filter((s) => s.usual && s.usual > 0 && s.value >= 2 * s.usual).sort((a, b) => b.multiple - a.multiple)[0] ?? null;

/** The account the reveal leads with: the one holding the best post, else the one with the most followers. */
export const leadAccount = <T extends RevealFacts>(facts: T[]): T | null =>
  [...facts].sort((a, b) => (bestPost(b)?.multiple ?? 0) - (bestPost(a)?.multiple ?? 0) || (b.followers ?? -1) - (a.followers ?? -1))[0] ?? null;

/**
 * The one big number of the reveal: the person's own best post against their
 * usual, when one really stood out (at least twice the account's median);
 * else followers; else the posts read. Always measured, never rounded up.
 */
export function revealHero(f: RevealFacts, platformName: string): { value: string; label: string; detail: string | null } {
  const best = bestPost(f);
  if (best) {
    const quote = best.text && best.text !== "(no caption)" ? `: \u201c${best.text.length >= 79 ? `${best.text.slice(0, 78).trimEnd()}\u2026` : best.text}\u201d` : "";
    return {
      value: `${best.multiple.toLocaleString("en-US")}x`,
      label: `your usual ${best.metric} on ${platformName}, from one ${best.format.toLowerCase()}`,
      detail: `${best.value.toLocaleString("en-US")} ${best.metric}${quote}`,
    };
  }
  if (f.followers != null) return { value: f.followers.toLocaleString("en-US"), label: `${f.followers === 1 ? "follower" : "followers"} on ${platformName}`, detail: null };
  return { value: f.postsSampled.toLocaleString("en-US"), label: `${f.postsSampled === 1 ? "post" : "posts"} read on ${platformName}`, detail: null };
}

/** One tick per post read, grouped by format, at most MAX_TICKS (scaled down evenly when there are more). Pure. */
export function ticksFor(formats: { format: string; count: number }[], total: number): { format: string; ticks: number }[] {
  const known = formats.reduce((s, f) => s + f.count, 0);
  const groups = known > 0 ? formats.filter((f) => f.count > 0) : total > 0 ? [{ format: "Post", count: total }] : [];
  const sum = groups.reduce((s, f) => s + f.count, 0);
  const scale = sum > MAX_TICKS ? MAX_TICKS / sum : 1;
  return groups.map((f) => ({ format: f.format, ticks: Math.max(1, Math.round(f.count * scale)) }));
}

