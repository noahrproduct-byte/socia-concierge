// Cross-industry inspiration (research plan R3.4). A pattern established in two or more other industries may be
// offered to a brand whose own industry hasn't shown it yet, as an idea to try and never as evidence for that
// industry. Inputs are industry-scope patterns only (built from the research account's reads, decision D2); no
// customer's results come in here (D5). Pure.
import { generalStatus, type PatternStatus } from "./patternStatus";

export type IndustryPattern = { industry: string; pattern: string; status: PatternStatus; medianMultiplier: number | null };

export type Inspiration = {
  pattern: string;
  /** The other industries where it is established, sorted. */
  establishedIn: string[];
  /** The median of those industries' medians; null when none was measured. */
  medianElsewhere: number | null;
  /** Whether the brand's own industry has not shown it at all, or only as an early candidate. */
  here: "not_seen" | "early";
  wording: string;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 100) / 100;
};
const list = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * Patterns to offer as inspiration to a brand in `own`. Left out: a pattern already established in the brand's own
 * industry (that is industry evidence, not inspiration), one that faded or was retired there (it was seen and did
 * not hold), and one the brand turned down recently.
 */
export function crossIndustryInspiration(rows: IndustryPattern[], own: string, opts: { max?: number; resting?: Set<string>; label?: (pattern: string) => string } = {}): Inspiration[] {
  const by = new Map<string, IndustryPattern[]>();
  for (const r of rows) by.set(r.pattern, [...(by.get(r.pattern) ?? []), r]);
  const out: Inspiration[] = [];
  for (const [pattern, all] of by) {
    if (opts.resting?.has(pattern)) continue;
    const mine = all.find((r) => same(r.industry, own))?.status ?? "none";
    if (mine === "established" || mine === "fading" || mine === "retired") continue;
    const others = all.filter((r) => !same(r.industry, own));
    const g = generalStatus(Object.fromEntries(others.map((r) => [r.industry, r.status])));
    if (!g.transferable) continue;
    const medianElsewhere = median(others.filter((r) => r.status === "established" && r.medianMultiplier != null).map((r) => r.medianMultiplier!));
    const here = mine === "candidate" ? "early" : "not_seen";
    const name = opts.label ? opts.label(pattern) : pattern;
    out.push({
      pattern, establishedIn: g.establishedIn, medianElsewhere, here,
      wording: `${name}: established in ${list(g.establishedIn)}${medianElsewhere != null ? ` (median ${medianElsewhere}x the creators' usual there)` : ""}; ${here === "early" ? `only early signs in ${own}` : `not yet seen in ${own}`}. An idea to try, not evidence for ${own}.`,
    });
  }
  return out
    .sort((a, b) => b.establishedIn.length - a.establishedIn.length || (b.medianElsewhere ?? 0) - (a.medianElsewhere ?? 0) || a.pattern.localeCompare(b.pattern))
    .slice(0, opts.max ?? 5);
}
