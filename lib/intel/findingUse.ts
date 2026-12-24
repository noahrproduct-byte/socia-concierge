// Which plan posts a stored finding shaped. The plan writer is shown a few of
// the brand's active findings (lib/intel/insightStore.ts), each with an id (F1, F2,
// ...), and a post's observed evidence line cites the one it uses in brackets
// ("[F2] ..."), the same way it cites the account's posts (P#) and niche Reels
// (R#). SOCIA keeps only lines citing an id the writer was really shown
// (lib/planItems.ts cleanEvidenceSplit), and stores which finding each id was
// on the plan (`findingsUsed`), so Home can say "Now used for" only when the
// link is real. Plans made before 2026-12-21 have no `findingsUsed`: no post
// is linked to any finding.
//
// Pure and client-safe.

import type { Deliverable } from "../schema";
import type { StoredInsight } from "./insight";

/** One finding the plan writer was shown: the id it cited it by, and the stored finding. */
export type FindingRef = { ref: string; id: string; fingerprint: string };

/** The experiment a stored finding is about and its verdict: the experiment's own finding, or the lesson it became once it ended (lib/growthEngine/lessons.ts). Null for any other finding. */
export function experimentOf(fingerprint: string): { id: string; verdict: string } | null {
  const [kind, id, verdict] = fingerprint.split(":");
  return (kind === "experiment" || kind === "lesson") && id && verdict ? { id, verdict } : null;
}

/** Whether two findings give the same answer of the same experiment. */
export function sameResult(a: string, b: string): boolean {
  const x = experimentOf(a), y = experimentOf(b);
  return Boolean(x && y && x.id === y.id && x.verdict === y.verdict);
}

/** The most findings the plan writer is shown. */
export const FINDINGS_MAX = 6;
/** Of those, the most from the account's own results (experiments, Overview); niche formats fill the rest, up to five as before. */
export const OWN_FINDINGS_MAX = 3;
const FORMATS_MAX = 5;

/** The Overview's findings that say something about a post (an outlier, a format, a place). Timing and cadence don't: SOCIA sets times, and a post can't change the pace. */
const OVERVIEW_POST_KINDS = /^[a-z]+:overview:(outlier|format|location):/;

/** Whether an active finding about the account's own results is one a planned post can build on. */
export function isPlanFinding(f: Pick<StoredInsight, "producer" | "fingerprint">): boolean {
  if (f.producer === "experiments") return true;
  return f.producer === "overview" && OVERVIEW_POST_KINDS.test(f.fingerprint);
}

/**
 * The findings the plan writer is shown, in prompt order: the niche formats (lib/nicheFormats.ts) first, then
 * the strongest of the account's own (experiments and Overview), at most FINDINGS_MAX in all. Each gets its id
 * in that order. Pure.
 */
export function pickPlanFindings<T extends Pick<StoredInsight, "id" | "fingerprint" | "producer" | "confidence">>(formats: T[], own: T[]): { formats: T[]; own: T[]; refs: FindingRef[] } {
  const mine = own.filter(isPlanFinding).sort((a, b) => b.confidence - a.confidence).slice(0, OWN_FINDINGS_MAX);
  const niche = formats.slice(0, Math.min(FORMATS_MAX, FINDINGS_MAX - mine.length));
  const refs = [...niche, ...mine].map((f, i) => ({ ref: `F${i + 1}`, id: f.id, fingerprint: f.fingerprint }));
  return { formats: niche, own: mine, refs };
}

/** The account's own findings as evidence lines, each with its id. "" without any. */
export function ownFindingsEvidence(list: Pick<StoredInsight, "title" | "observation">[], refs: string[]): string {
  return list.map((f, i) => (refs[i] ? `- [${refs[i]}] ${f.title.replace(/\.$/, "")}. ${f.observation}` : "")).filter(Boolean).join("\n");
}

/** The finding ids a line cites, in brackets: "[F2]", "[F1, P3]". */
export function citedFindings(line: string): string[] {
  const out: string[] = [];
  for (const m of line.toUpperCase().matchAll(/\[([^\]]*)\]/g)) for (const id of m[1].match(/\bF\d{1,2}\b/g) ?? []) if (!out.includes(id)) out.push(id);
  return out;
}

type Item = Deliverable["weeklyPlan"][number];

/**
 * A day of a plan built one day at a time (lib/planStepsServer.ts) is written from that day's evidence, so its
 * F2 can be another finding than an earlier day's F2. This folds the day's shown findings into the plan's list:
 * a finding already there keeps its id, a new one takes its own id when that is free or the next free one, and
 * the day's observed lines are renamed to match. Pure.
 */
export function mergeFindings(existing: FindingRef[] | undefined, shown: FindingRef[], item: Item): { findingsUsed: FindingRef[]; item: Item } {
  const list = [...(existing ?? [])];
  const rename = new Map<string, string>();
  const nextFree = () => {
    for (let n = 1; ; n++) if (!list.some((f) => f.ref === `F${n}`)) return `F${n}`;
  };
  for (const f of shown) {
    const same = list.find((e) => e.id === f.id) ?? list.find((e) => e.fingerprint === f.fingerprint);
    if (same) { rename.set(f.ref, same.ref); continue; }
    const ref = list.some((e) => e.ref === f.ref) ? nextFree() : f.ref;
    list.push({ ...f, ref });
    rename.set(f.ref, ref);
  }
  const split = item.evidenceSplit;
  if (!split?.observed.length || [...rename].every(([a, b]) => a === b)) return { findingsUsed: list, item };
  const observed = split.observed.map((l) => l.replace(/\[([^\]]*)\]/g, (_m, inner: string) => `[${inner.replace(/\b[Ff](\d{1,2})\b/g, (id: string) => rename.get(id.toUpperCase()) ?? id)}]`));
  return { findingsUsed: list, item: { ...item, evidenceSplit: { ...split, observed } } };
}

/** A plan post that cites a finding. `id` is the post's own id; posts saved without one have null. */
export type FindingUse = { index: number; id: string | null; title: string; day: string };

/**
 * The plan's posts that cite this stored finding in their observed evidence, in plan order. The finding is
 * matched by its stored id, or by its fingerprint when no entry has that id (a finding SOCIA found again as a
 * new row, or an experiment's result that is a lesson now). A result a post can build on is also used by the posts
 * SOCIA kept as built on that experiment (`builtOn`, lib/planGenerate.ts). A post the person turned down isn't one
 * it is used for. Pure.
 */
export function postsUsingFinding(plan: Pick<Deliverable, "findingsUsed" | "weeklyPlan"> | null | undefined, finding: Pick<StoredInsight, "id" | "fingerprint">): FindingUse[] {
  const used = Array.isArray(plan?.findingsUsed) ? plan.findingsUsed : [];
  const byId = used.filter((f) => f.id === finding.id);
  const same = byId.length ? byId : used.filter((f) => f.fingerprint === finding.fingerprint);
  const refs = new Set((same.length ? same : used.filter((f) => sameResult(f.fingerprint, finding.fingerprint))).map((f) => f.ref));
  const exp = experimentOf(finding.fingerprint), lead = exp && (exp.verdict === "supported" || exp.verdict === "ahead") ? exp.id : null;
  if (!refs.size && !lead) return [];
  return (plan?.weeklyPlan ?? []).flatMap((p, index) => {
    if (p.decision?.status === "rejected") return [];
    const lines = p.evidenceSplit?.observed ?? [];
    const built = lead != null && Array.isArray(p.builtOn) && p.builtOn.includes(lead);
    if (!built && !lines.some((l) => typeof l === "string" && citedFindings(l).some((r) => refs.has(r)))) return [];
    return [{ index, id: p.id ?? null, title: (p.title || p.hook || p.concept || "").trim(), day: p.day }];
  });
}
