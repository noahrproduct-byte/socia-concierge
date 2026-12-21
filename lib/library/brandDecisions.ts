// What a brand approved and turned down, per pattern (research plan R2.4). The person's calls on their plan posts
// (lib/schema.ts PlanDecision) are already kept on each post; a post also records the pattern it was built on
// (lib/library/planPatterns.ts). This joins the two, for that brand's plans only. Pure.
//
// A turned-down pattern is not offered again for four weeks unless the person asks for it (TURNED_DOWN_DAYS in
// brandResults.ts). One rejection is a call on one post, not a verdict on the pattern for good: it lapses.
import type { Deliverable } from "@/lib/schema";
import { TURNED_DOWN_DAYS } from "./brandResults";
import { cleanPatterns } from "./planPatterns";
import { patternLabel } from "./brandResultsFromPlans";

type PlanRow = { created_at: string; data: { weeklyPlan?: Deliverable["weeklyPlan"] } | null };

export type PatternDecisions = {
  pattern: string;
  approved: number;
  rejected: number;
  /** The latest time a post built on it was turned down; null when none was. */
  turnedDownAt: string | null;
  /** That one is inside the four weeks, and nothing built on the pattern was approved after it. */
  resting: boolean;
};

const DAY = 86_400_000;

export function patternDecisions(plans: PlanRow[], now: Date): PatternDecisions[] {
  const by = new Map<string, { approved: number; rejected: number; down: string | null; up: string | null }>();
  for (const p of plans) {
    for (const it of p.data?.weeklyPlan ?? []) {
      const d = it.decision;
      if (!d || !Number.isFinite(Date.parse(d.at))) continue;
      for (const key of cleanPatterns(it.patterns)) {
        const row = by.get(key) ?? { approved: 0, rejected: 0, down: null, up: null };
        if (d.status === "rejected") { row.rejected++; if (!row.down || d.at > row.down) row.down = d.at; }
        else if (d.status === "approved") { row.approved++; if (!row.up || d.at > row.up) row.up = d.at; }
        by.set(key, row);
      }
    }
  }
  return [...by.entries()]
    .map(([pattern, r]) => ({
      pattern, approved: r.approved, rejected: r.rejected, turnedDownAt: r.down,
      resting: Boolean(r.down) && now.getTime() - Date.parse(r.down!) <= TURNED_DOWN_DAYS * DAY && !(r.up && r.up > r.down!),
    }))
    .sort((a, b) => Number(b.resting) - Number(a.resting) || b.rejected + b.approved - (a.rejected + a.approved) || a.pattern.localeCompare(b.pattern));
}

/** The turned-down time per pattern that is still resting, for rankForBrand. */
export const turnedDownMap = (plans: PlanRow[], now: Date): Record<string, string> =>
  Object.fromEntries(patternDecisions(plans, now).filter((d) => d.resting).map((d) => [d.pattern, d.turnedDownAt!]));

/** What the plan writer is told; "" when no decided post carried a pattern. */
export function patternDecisionsBlock(plans: PlanRow[], now: Date): string {
  const all = patternDecisions(plans, now);
  const resting = all.filter((d) => d.resting).slice(0, 6);
  const liked = all.filter((d) => d.approved > 0 && !d.resting).slice(0, 6);
  if (!resting.length && !liked.length) return "";
  return [
    resting.length ? `Patterns they turned down in the last ${TURNED_DOWN_DAYS / 7} weeks (don't build a post on one of these unless they ask for it):\n${resting.map((d) => `- ${patternLabel(d.pattern)} (turned down ${d.turnedDownAt!.slice(0, 10)})`).join("\n")}` : "",
    liked.length ? `Patterns in ideas they approved (an approval is a taste, not a result):\n${liked.map((d) => `- ${patternLabel(d.pattern)} (${d.approved} approved${d.rejected ? `, ${d.rejected} turned down earlier` : ""})`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}
